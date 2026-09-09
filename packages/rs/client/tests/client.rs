use std::collections::HashMap;

use dbx_tools_client::Client;
use dbx_tools_core::DatabricksAuthOptions;

#[tokio::test]
async fn central_client_exposes_generated_services() {
    let client = Client::with_options(DatabricksAuthOptions {
        host: Some("https://example.cloud.databricks.com".into()),
        auth_type: Some("app_obo".into()),
        request_headers: Some(HashMap::from([(
            "authorization".into(),
            "Bearer test-token".into(),
        )])),
        ..Default::default()
    })
    .await
    .unwrap();

    assert_eq!(client.host(), "https://example.cloud.databricks.com");
    let _ = &client.dataquality;
    let _ = &client.jobs;
    let _ = &client.postgres;
}
