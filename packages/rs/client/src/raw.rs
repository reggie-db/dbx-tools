//! Authenticated raw Databricks requests with one rejected-token retry.

use reqwest::{
    header::{HeaderMap, ACCEPT, AUTHORIZATION, CONTENT_TYPE},
    Method,
};
use serde_json::Value;

use crate::{
    authorize_request, execute_request_with_auth_retry, AuthorizationHeaderSupplier, Client,
};

impl Client {
    /// Return the resolved Databricks profile name.
    pub fn profile(&self) -> String {
        self.auth.status().profile
    }

    /// Send an authenticated JSON `GET` request.
    pub async fn get(&self, path: &str) -> Result<Value, ClientError> {
        self.request(Method::GET, path, None).await
    }

    /// Send an authenticated JSON `POST` request.
    pub async fn post(&self, path: &str, body: Value) -> Result<Value, ClientError> {
        self.request(Method::POST, path, Some(body)).await
    }

    /// Send an authenticated request and retry once when Databricks rejects the token.
    ///
    /// The returned response is not buffered, so callers can either read its raw bytes or
    /// consume its byte stream. Caller-provided authorization headers are ignored.
    pub async fn request_raw(
        &self,
        method: Method,
        path: &str,
        mut headers: HeaderMap,
        body: Option<Vec<u8>>,
    ) -> Result<reqwest::Response, ClientError> {
        headers.remove(AUTHORIZATION);
        let url = format!("{}/{}", self.host, path.trim_start_matches('/'));
        let mut request = self.http.request(method, url).headers(headers);
        if let Some(body) = body {
            request = request.body(body);
        }
        let mut request = request.build()?;
        let authorization = AuthorizationHeaderSupplier::new(self.auth.clone());
        authorize_request(&authorization, &mut request)
            .await
            .map_err(|error| ClientError::Authentication(error.to_string()))?;
        execute_request_with_auth_retry(&authorization, &self.http, request)
            .await
            .map_err(Into::into)
    }

    /// Send an authenticated JSON request and decode its successful response.
    pub async fn request(
        &self,
        method: Method,
        path: &str,
        body: Option<Value>,
    ) -> Result<Value, ClientError> {
        let mut headers = HeaderMap::new();
        headers.insert(
            ACCEPT,
            "application/json".parse().expect("valid accept header"),
        );
        let body = body.map(|value| serde_json::to_vec(&value)).transpose()?;
        if body.is_some() {
            headers.insert(
                CONTENT_TYPE,
                "application/json"
                    .parse()
                    .expect("valid content type header"),
            );
        }
        let response = self.request_raw(method, path, headers, body).await?;
        let status = response.status();
        let bytes = response.bytes().await?;
        if !status.is_success() {
            return Err(ClientError::Api {
                status: status.as_u16(),
                path: path.to_owned(),
                detail: String::from_utf8_lossy(&bytes).into_owned(),
            });
        }
        serde_json::from_slice(&bytes).map_err(Into::into)
    }
}

/// Errors returned by [`Client`].
#[derive(Debug, thiserror::Error)]
pub enum ClientError {
    /// Authentication could not resolve or refresh a credential.
    #[error("Databricks authentication failed: {0}")]
    Authentication(String),
    /// Databricks returned an unsuccessful API response.
    #[error("Databricks API {path} returned HTTP {status}: {detail}")]
    Api {
        /// HTTP response status.
        status: u16,
        /// Requested Databricks API path.
        path: String,
        /// Response body retained for diagnostics.
        detail: String,
    },
    /// The HTTP request failed before a response was returned.
    #[error("Databricks request failed: {0}")]
    Http(#[from] reqwest::Error),
    /// A successful response did not contain valid JSON.
    #[error("Databricks response JSON is invalid: {0}")]
    Json(#[from] serde_json::Error),
}

#[cfg(test)]
mod tests {
    use dbx_tools_core::DatabricksAuthOptions;
    use reqwest::{
        header::{HeaderMap, HeaderValue},
        Method, StatusCode,
    };
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    use super::*;

    #[tokio::test]
    async fn raw_requests_forward_headers_and_retry_one_unauthorized_response() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let server = tokio::spawn(async move {
            for (status, response_body) in [
                ("401 Unauthorized", r#"{"error":"expired"}"#),
                ("200 OK", r#"{"data":[{"embedding":[1.0]}]}"#),
            ] {
                let (mut socket, _) = listener.accept().await.unwrap();
                let mut request = vec![0; 4096];
                let length = socket.read(&mut request).await.unwrap();
                let request = String::from_utf8_lossy(&request[..length]).to_ascii_lowercase();
                assert!(request.contains("authorization: bearer test-token"));
                assert!(request.contains("originator: codex_cli_rs"));
                assert!(request.ends_with(r#"{"input":"hello"}"#));
                socket
                    .write_all(
                        format!(
                            "HTTP/1.1 {status}\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{response_body}",
                            response_body.len()
                        )
                        .as_bytes(),
                    )
                    .await
                    .unwrap();
            }
        });
        let directory = tempfile::tempdir().unwrap();
        let config_file = directory.path().join("databrickscfg");
        std::fs::write(
            &config_file,
            format!("[DEFAULT]\nhost = http://{address}\nauth_type = pat\ntoken = test-token\n"),
        )
        .unwrap();
        let client = Client::with_options(DatabricksAuthOptions {
            profile: Some("DEFAULT".into()),
            config_file: Some(config_file.to_string_lossy().into_owned()),
            cache_dir: Some(
                directory
                    .path()
                    .join("cache")
                    .to_string_lossy()
                    .into_owned(),
            ),
            prefer_user_to_machine: false,
            ..Default::default()
        })
        .await
        .unwrap();
        let mut headers = HeaderMap::new();
        headers.insert("originator", HeaderValue::from_static("codex_cli_rs"));

        let response = client
            .request_raw(
                Method::POST,
                "/serving-endpoints/embedding/invocations",
                headers,
                Some(br#"{"input":"hello"}"#.to_vec()),
            )
            .await
            .unwrap();

        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(
            response.bytes().await.unwrap().as_ref(),
            br#"{"data":[{"embedding":[1.0]}]}"#
        );
        server.await.unwrap();
    }
}
