use std::collections::HashMap;

use base64::{
    engine::general_purpose::{STANDARD_NO_PAD, URL_SAFE_NO_PAD},
    Engine,
};
use dbx_tools_json::{parse_json_bytes, JsonValue};

/// Decoded JWT claims keyed by claim name.
pub type JwtClaims = HashMap<String, JsonValue>;

/// String-claim splitting behavior for [`unverified_jwt_claim_values`].
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, uniffi::Enum)]
pub enum JwtClaimSplit {
    /// Split the claim on commas.
    #[default]
    Comma,
    /// Split the claim on ASCII or Unicode whitespace.
    Whitespace,
    /// Return the complete string claim as one value.
    None,
}

/// Controls how [`unverified_jwt_claim_values`] reads string claims.
#[derive(Clone, Copy, Debug, Eq, PartialEq, uniffi::Record)]
pub struct JwtClaimValuesOptions {
    /// Delimiter used for string claims.
    pub split: JwtClaimSplit,
}

impl Default for JwtClaimValuesOptions {
    fn default() -> Self {
        Self {
            split: JwtClaimSplit::Comma,
        }
    }
}

/// Decode JWT claims without verifying the signature or validating any claim.
///
/// The input may include a case-insensitive `Bearer` scheme and may omit the
/// signature segment. Invalid inputs return an empty map.
#[uniffi::export]
pub fn unverified_jwt_claims(input: String) -> JwtClaims {
    parsed_jwt_claims(&input)
}

/// Decode one JSON-compatible JWT claim without verifying the token.
#[uniffi::export]
pub fn unverified_jwt_claim_value(input: String, claim: String) -> Option<JsonValue> {
    parsed_jwt_claims(&input).remove(&claim)
}

/// Decode one multi-valued JWT claim without verifying the token.
///
/// Arrays return their values. String claims use the requested split behavior.
/// Omitted options split on commas. An empty string produces no values, while
/// surrounding whitespace and every other JSON type are preserved.
#[uniffi::export(default(options = None))]
pub fn unverified_jwt_claim_values(
    input: String,
    claim: String,
    options: Option<JwtClaimValuesOptions>,
) -> Vec<JsonValue> {
    let options = options.unwrap_or_default();
    match parsed_jwt_claims(&input).remove(&claim) {
        Some(JsonValue::Array { values }) => values,
        Some(JsonValue::String { value }) => split_values(value, options),
        Some(value) => vec![value],
        None => Vec::new(),
    }
}

fn parsed_jwt_claims(input: &str) -> JwtClaims {
    jwt_payload(input)
        .and_then(decode_segment)
        .and_then(|payload| match parse_json_bytes(&payload) {
            Some(JsonValue::Object { values }) => Some(values),
            _ => None,
        })
        .unwrap_or_default()
}

fn jwt_payload(input: &str) -> Option<&str> {
    let input = strip_bearer(input.trim());
    let mut segments = input.split('.');
    let header = segments.next()?;
    let payload = segments.next()?;
    let signature = segments.next();

    if header.is_empty()
        || payload.is_empty()
        || signature.is_some_and(str::is_empty)
        || segments.next().is_some()
        || base64_segment(header).is_none()
        || signature.is_some_and(|segment| base64_segment(segment).is_none())
    {
        return None;
    }
    Some(payload)
}

fn strip_bearer(input: &str) -> &str {
    let Some(prefix) = input.get(..6) else {
        return input;
    };
    if !prefix.eq_ignore_ascii_case("bearer") {
        return input;
    }
    let remainder = &input[6..];
    let token = remainder.trim_start();
    if token.len() == remainder.len() {
        input
    } else {
        token
    }
}

fn decode_segment(segment: &str) -> Option<Vec<u8>> {
    let unpadded = base64_segment(segment)?;
    let engine = if unpadded.bytes().any(|byte| matches!(byte, b'+' | b'/')) {
        &STANDARD_NO_PAD
    } else {
        &URL_SAFE_NO_PAD
    };
    engine.decode(unpadded).ok()
}

fn base64_segment(segment: &str) -> Option<&str> {
    let unpadded = segment.trim_end_matches('=');
    let padding = segment.len() - unpadded.len();
    if unpadded.is_empty()
        || padding > 2
        || (padding > 0 && segment.len() % 4 != 0)
        || unpadded.len() % 4 == 1
        || unpadded.contains('=')
        || !unpadded
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'+' | b'/'))
        || (unpadded.bytes().any(|byte| matches!(byte, b'-' | b'_'))
            && unpadded.bytes().any(|byte| matches!(byte, b'+' | b'/')))
    {
        return None;
    }
    Some(unpadded)
}

fn split_values(value: String, options: JwtClaimValuesOptions) -> Vec<JsonValue> {
    match options.split {
        JwtClaimSplit::Comma => value
            .split(',')
            .filter(|value| !value.is_empty())
            .map(|value| JsonValue::String {
                value: value.to_owned(),
            })
            .collect(),
        JwtClaimSplit::Whitespace => value
            .split(char::is_whitespace)
            .filter(|value| !value.is_empty())
            .map(|value| JsonValue::String {
                value: value.to_owned(),
            })
            .collect(),
        JwtClaimSplit::None if value.is_empty() => Vec::new(),
        JwtClaimSplit::None => vec![JsonValue::String { value }],
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use base64::{
        engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD},
        Engine,
    };
    use dbx_tools_json::JsonValue;
    use serde_json::{json, Value};

    use super::{
        unverified_jwt_claim_value, unverified_jwt_claim_values, unverified_jwt_claims,
        JwtClaimSplit, JwtClaimValuesOptions, JwtClaims,
    };

    fn token(claims: &Value, signature: bool) -> String {
        let payload = URL_SAFE_NO_PAD.encode(serde_json::to_vec(claims).unwrap());
        format!("e30.{payload}{}", if signature { ".c2ln" } else { "" })
    }

    fn string_values(values: &[&str]) -> Vec<JsonValue> {
        values
            .iter()
            .map(|value| JsonValue::String {
                value: (*value).to_owned(),
            })
            .collect()
    }

    #[test]
    fn decodes_supported_token_formats() {
        let claims = json!({"sub": "user-1", "exp": 42});
        let unsigned = token(&claims, false);
        let signed = token(&claims, true);

        for input in [
            unsigned,
            signed.clone(),
            format!("  Bearer {signed}  "),
            format!("\tbEaReR\t{signed}\n"),
        ] {
            assert_eq!(
                unverified_jwt_claims(input),
                JwtClaims::from([
                    ("exp".to_owned(), JsonValue::Integer { value: 42 }),
                    (
                        "sub".to_owned(),
                        JsonValue::String {
                            value: "user-1".to_owned(),
                        },
                    ),
                ])
            );
        }
    }

    #[test]
    fn decodes_standard_padded_base64() {
        let claims = json!({"sub": "padded"});
        let payload = STANDARD.encode(serde_json::to_vec(&claims).unwrap());

        assert_eq!(
            unverified_jwt_claim_value(format!("e30.{payload}"), "sub".to_owned()),
            Some(JsonValue::String {
                value: "padded".to_owned()
            })
        );
    }

    #[test]
    fn reads_scalar_and_multi_valued_claims() {
        let input = token(
            &json!({
                "active": true,
                "exp": 42,
                "roles": ["admin", "analyst", 7, null],
                "scope": "catalog:read,  sql:execute,",
                "structured": {"ignored": true}
            }),
            true,
        );

        assert_eq!(
            unverified_jwt_claim_value(input.clone(), "active".to_owned()),
            Some(JsonValue::Boolean { value: true })
        );
        assert_eq!(
            unverified_jwt_claim_value(input.clone(), "exp".to_owned()),
            Some(JsonValue::Integer { value: 42 })
        );
        assert_eq!(
            unverified_jwt_claim_values(input.clone(), "roles".to_owned(), None),
            [
                JsonValue::String {
                    value: "admin".to_owned()
                },
                JsonValue::String {
                    value: "analyst".to_owned()
                },
                JsonValue::Integer { value: 7 },
                JsonValue::Null,
            ]
        );
        assert_eq!(
            unverified_jwt_claim_values(input.clone(), "scope".to_owned(), None),
            string_values(&["catalog:read", "  sql:execute"])
        );
        assert_eq!(
            unverified_jwt_claim_value(input, "structured".to_owned()),
            Some(JsonValue::Object {
                values: HashMap::from([("ignored".to_owned(), JsonValue::Boolean { value: true })])
            })
        );
    }

    #[test]
    fn configures_string_claim_splitting() {
        let input = token(&json!({"scope": "  catalog:read,\t sql:execute  "}), true);

        assert_eq!(
            unverified_jwt_claim_values(
                input.clone(),
                "scope".to_owned(),
                Some(JwtClaimValuesOptions {
                    split: JwtClaimSplit::Whitespace,
                }),
            ),
            string_values(&["catalog:read,", "sql:execute"])
        );
        assert_eq!(
            unverified_jwt_claim_values(
                input,
                "scope".to_owned(),
                Some(JwtClaimValuesOptions {
                    split: JwtClaimSplit::None,
                }),
            ),
            string_values(&["  catalog:read,\t sql:execute  "])
        );
    }

    #[test]
    fn rejects_invalid_tokens() {
        for input in [
            "",
            "payload",
            "header.payload.signature.extra",
            "header.%%%",
            "%%%.e30",
            "e30.e30.%%%",
            "e30=.e30",
            "header.W10",
            "Bearer",
        ] {
            assert!(
                unverified_jwt_claims(input.to_owned()).is_empty(),
                "{input}"
            );
        }
    }
}
