use std::{
    env,
    error::Error,
    fs::{self, File},
    path::{Path, PathBuf},
};

use progenitor::{GenerationSettings, Generator, InterfaceStyle};
use quote::{format_ident, quote};

fn openapi_inputs(root: &Path) -> Result<Vec<(String, PathBuf)>, Box<dyn Error>> {
    let mut inputs = fs::read_dir(root)?
        .filter_map(Result::ok)
        .filter(|entry| entry.file_type().is_ok_and(|kind| kind.is_dir()))
        .map(|entry| {
            (
                entry.file_name().to_string_lossy().into_owned(),
                entry.path().join("openapi.json"),
            )
        })
        .filter(|(_, path)| path.is_file())
        .collect::<Vec<_>>();
    inputs.sort_by(|left, right| left.0.cmp(&right.0));
    Ok(inputs)
}

fn main() -> Result<(), Box<dyn Error>> {
    let manifest_directory = PathBuf::from(env::var_os("CARGO_MANIFEST_DIR").unwrap());
    let openapi_directory = manifest_directory.join("assets/openapi");
    let inputs = openapi_inputs(&openapi_directory)?;
    let mut modules = Vec::new();

    println!("cargo:rerun-if-changed={}", openapi_directory.display());
    for (name, path) in inputs {
        println!("cargo:rerun-if-changed={}", path.display());
        let module_name = format_ident!("{}", name.replace('-', "_"));
        let spec: openapiv3::OpenAPI = serde_json::from_reader(File::open(path)?)?;
        let mut settings = GenerationSettings::default();
        settings
            .with_interface(InterfaceStyle::Builder)
            .with_inner_type(quote!(crate::AuthorizationHeaderSupplier))
            .with_pre_hook_async(quote!(crate::authorize_request));
        let generated = Generator::new(&settings).generate_tokens(&spec)?;
        modules.push((name, module_name, generated));
    }

    let module_definitions = modules.iter().map(|(name, module_name, generated)| {
        let description = format!("Client generated from the pinned {name} OpenAPI document.");
        quote! {
            #[doc = #description]
            pub mod #module_name {
                #generated

                impl ClientHooks<crate::AuthorizationHeaderSupplier> for Client {
                    async fn exec(
                        &self,
                        request: reqwest::Request,
                        _info: &OperationInfo,
                    ) -> reqwest::Result<reqwest::Response> {
                        crate::execute_request_with_auth_retry(
                            &self.inner,
                            &self.client,
                            request,
                        )
                        .await
                    }
                }
            }
        }
    });
    let fields = modules.iter().map(|(name, module_name, _)| {
        let description = format!("Generated {name} API client.");
        quote! {
            #[doc = #description]
            pub #module_name: #module_name::Client,
        }
    });
    let initializers = modules.iter().map(|(_, module_name, _)| {
        quote! {
            #module_name: #module_name::Client::new_with_client(
                &host,
                http_client.clone(),
                authorization.clone(),
            ),
        }
    });
    let generated = quote! {
        #(#module_definitions)*

        /// Databricks API clients sharing one HTTP connection pool and base URL.
        #[derive(Clone)]
        pub struct Client {
            pub(crate) auth: std::sync::Arc<dbx_tools_core::PersistentAuth>,
            pub(crate) host: String,
            pub(crate) http: reqwest::Client,
            #(#fields)*
        }

        impl Client {
            /// Discover Databricks authentication from the current environment and profiles.
            pub async fn new() -> Result<Self, crate::ClientError> {
                Self::with_options(dbx_tools_core::DatabricksAuthOptions::default()).await
            }

            /// Resolve explicit Databricks authentication options.
            pub async fn with_options(
                options: dbx_tools_core::DatabricksAuthOptions,
            ) -> Result<Self, crate::ClientError> {
                let auth = dbx_tools_core::create_persistent_auth(options, None)
                    .await
                    .map_err(|error| crate::ClientError::Authentication(error.to_string()))?;
                Self::from_auth(auth)
            }

            /// Construct all API clients from resolved authentication.
            pub fn from_auth(
                auth: std::sync::Arc<dbx_tools_core::PersistentAuth>,
            ) -> Result<Self, crate::ClientError> {
                Self::from_auth_with_client(auth, reqwest::Client::new())
            }

            /// Construct all API clients from resolved authentication and an HTTP client.
            pub fn from_auth_with_client(
                auth: std::sync::Arc<dbx_tools_core::PersistentAuth>,
                http_client: reqwest::Client,
            ) -> Result<Self, crate::ClientError> {
                let host = auth.status().host.trim_end_matches('/').to_owned();
                if host.is_empty() {
                    return Err(crate::ClientError::Authentication(
                        "resolved Databricks host is empty".into(),
                    ));
                }
                let authorization = crate::AuthorizationHeaderSupplier::new(auth.clone());
                Ok(Self {
                    auth,
                    host: host.clone(),
                    http: http_client.clone(),
                    #(#initializers)*
                })
            }

            /// Return the configured Databricks host.
            pub fn host(&self) -> &str {
                &self.host
            }

            /// Return the resolved Databricks authentication.
            pub fn auth(&self) -> &std::sync::Arc<dbx_tools_core::PersistentAuth> {
                &self.auth
            }
        }
    };
    let syntax: syn::File = syn::parse2(generated)?;
    let output = PathBuf::from(env::var_os("OUT_DIR").unwrap()).join("generated.rs");
    fs::write(output, prettyplease::unparse(&syntax))?;
    Ok(())
}
