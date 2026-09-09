//! Databricks Lakebase database credential generation.

use dbx_tools_client::postgres::types::PostgresGenerateDatabaseCredentialBody;

use super::{discovery::generated_client_error, session::DatabricksSessionCache, LakebaseError};

pub(super) async fn generate_database_credential(
    sessions: &DatabricksSessionCache,
    startup_user: Option<&str>,
    endpoint: &str,
) -> Result<String, LakebaseError> {
    let profile = sessions.resolve_profile(startup_user)?;
    let client = sessions.get(profile.as_deref()).await?;
    let response = client
        .postgres
        .postgres_generate_database_credential()
        .body(PostgresGenerateDatabaseCredentialBody {
            endpoint: Some(endpoint.to_owned()),
            ..Default::default()
        })
        .send()
        .await
        .map_err(generated_client_error)?
        .into_inner();
    response
        .token
        .filter(|token| !token.is_empty())
        .ok_or_else(|| {
            LakebaseError::InvalidResponse("credential response did not contain token".into())
        })
}
