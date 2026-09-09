//! Generated Databricks API clients with shared authentication and raw requests.

#![deny(missing_docs)]
#![deny(rustdoc::broken_intra_doc_links)]

mod raw;

use std::sync::Arc;

use dbx_tools_core::PersistentAuth;

pub use raw::ClientError;

#[allow(missing_docs, clippy::all)]
mod generated {
    include!(concat!(env!("OUT_DIR"), "/generated.rs"));
}

pub use generated::*;

/// Asynchronous request authorization backed by resolved Databricks authentication.
#[derive(Clone)]
pub struct AuthorizationHeaderSupplier {
    auth: Arc<PersistentAuth>,
}

#[derive(Clone)]
struct UsedAccessToken(String);

impl std::fmt::Debug for AuthorizationHeaderSupplier {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("AuthorizationHeaderSupplier")
            .finish_non_exhaustive()
    }
}

impl AuthorizationHeaderSupplier {
    fn new(auth: Arc<PersistentAuth>) -> Self {
        Self { auth }
    }
}

async fn authorize_request(
    authorization: &AuthorizationHeaderSupplier,
    request: &mut reqwest::Request,
) -> Result<(), String> {
    let header = authorization
        .auth
        .authorization_header_for_url(request.url().as_str().to_owned())
        .await
        .map_err(|error| error.to_string())?;
    if let Some(header) = header {
        let access_token = header
            .split_once(' ')
            .map(|(_, access_token)| access_token)
            .unwrap_or(&header)
            .to_owned();
        let value = header
            .parse::<reqwest::header::HeaderValue>()
            .map_err(|error| error.to_string())?;
        request
            .headers_mut()
            .insert(reqwest::header::AUTHORIZATION, value);
        request
            .extensions_mut()
            .insert(UsedAccessToken(access_token));
    } else {
        request.headers_mut().remove(reqwest::header::AUTHORIZATION);
        request.extensions_mut().remove::<UsedAccessToken>();
    }
    Ok(())
}

async fn execute_request_with_auth_retry(
    authorization: &AuthorizationHeaderSupplier,
    http_client: &reqwest::Client,
    request: reqwest::Request,
) -> reqwest::Result<reqwest::Response> {
    let retry_request = request.try_clone();
    let stale_access_token = request
        .extensions()
        .get::<UsedAccessToken>()
        .map(|token| token.0.clone());
    let response = http_client.execute(request).await?;
    if response.status() != reqwest::StatusCode::UNAUTHORIZED {
        return Ok(response);
    }
    let (Some(mut retry_request), Some(stale_access_token)) = (retry_request, stale_access_token)
    else {
        return Ok(response);
    };
    if authorization
        .auth
        .refresh_rejected_token(stale_access_token)
        .await
        .is_err()
        || authorize_request(authorization, &mut retry_request)
            .await
            .is_err()
    {
        return Ok(response);
    }
    drop(response);
    http_client.execute(retry_request).await
}
