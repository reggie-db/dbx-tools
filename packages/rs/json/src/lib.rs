use std::collections::HashMap;

use serde_json::Value;

/// JSON-compatible value shared by generated UniFFI bindings.
#[derive(Clone, Debug, PartialEq, uniffi::Enum)]
pub enum JsonValue {
    Null,
    Boolean { value: bool },
    Integer { value: i64 },
    UnsignedInteger { value: u64 },
    Float { value: f64 },
    String { value: String },
    Array { values: Vec<JsonValue> },
    Object { values: HashMap<String, JsonValue> },
}

impl From<Value> for JsonValue {
    fn from(value: Value) -> Self {
        match value {
            Value::Null => Self::Null,
            Value::Bool(value) => Self::Boolean { value },
            Value::Number(value) => {
                if let Some(value) = value.as_i64() {
                    Self::Integer { value }
                } else if let Some(value) = value.as_u64() {
                    Self::UnsignedInteger { value }
                } else {
                    Self::Float {
                        value: value
                            .as_f64()
                            .expect("serde_json numbers have an f64 representation"),
                    }
                }
            }
            Value::String(value) => Self::String { value },
            Value::Array(values) => Self::Array {
                values: values.into_iter().map(Self::from).collect(),
            },
            Value::Object(values) => Self::Object {
                values: values
                    .into_iter()
                    .map(|(key, value)| (key, Self::from(value)))
                    .collect(),
            },
        }
    }
}

/// Parse JSON text without throwing on malformed input.
///
/// JSON whitespace before and after the value is accepted. Empty,
/// whitespace-only, and malformed inputs return `None`.
#[uniffi::export]
pub fn parse_json(input: String) -> Option<JsonValue> {
    parse_json_str(&input)
}

/// Parse JSON text only when its top-level value is an object.
#[uniffi::export]
pub fn parse_json_object(input: String) -> Option<HashMap<String, JsonValue>> {
    match parse_json(input) {
        Some(JsonValue::Object { values }) => Some(values),
        _ => None,
    }
}

/// Whether JSON text contains a top-level object.
#[uniffi::export]
pub fn is_json_object(input: String) -> bool {
    json_matches(input, |value| matches!(value, JsonValue::Object { .. }))
}

/// Whether JSON text contains a top-level array.
#[uniffi::export]
pub fn is_json_array(input: String) -> bool {
    json_matches(input, |value| matches!(value, JsonValue::Array { .. }))
}

/// Whether JSON text contains a top-level string.
#[uniffi::export]
pub fn is_json_string(input: String) -> bool {
    json_matches(input, |value| matches!(value, JsonValue::String { .. }))
}

/// Whether JSON text contains a top-level number.
#[uniffi::export]
pub fn is_json_number(input: String) -> bool {
    json_matches(input, |value| {
        matches!(
            value,
            JsonValue::Integer { .. } | JsonValue::UnsignedInteger { .. } | JsonValue::Float { .. }
        )
    })
}

/// Whether JSON text contains a top-level boolean.
#[uniffi::export]
pub fn is_json_boolean(input: String) -> bool {
    json_matches(input, |value| matches!(value, JsonValue::Boolean { .. }))
}

/// Whether JSON text contains a top-level null.
#[uniffi::export]
pub fn is_json_null(input: String) -> bool {
    json_matches(input, |value| matches!(value, JsonValue::Null))
}

/// Parse JSON from UTF-8 bytes for Rust callers that already own encoded data.
pub fn parse_json_bytes(input: &[u8]) -> Option<JsonValue> {
    serde_json::from_slice::<Value>(input)
        .ok()
        .map(JsonValue::from)
}

fn parse_json_str(input: &str) -> Option<JsonValue> {
    serde_json::from_str::<Value>(input)
        .ok()
        .map(JsonValue::from)
}

fn json_matches(input: String, predicate: impl FnOnce(&JsonValue) -> bool) -> bool {
    parse_json(input).as_ref().is_some_and(predicate)
}

uniffi::setup_scaffolding!();

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use super::{
        is_json_array, is_json_boolean, is_json_null, is_json_number, is_json_object,
        is_json_string, parse_json, parse_json_object, JsonValue,
    };

    #[test]
    fn parses_nested_json_with_surrounding_whitespace() {
        assert_eq!(
            parse_json(" \n {\"active\":true,\"items\":[1,null]} \t".to_owned()),
            Some(JsonValue::Object {
                values: HashMap::from([
                    ("active".to_owned(), JsonValue::Boolean { value: true },),
                    (
                        "items".to_owned(),
                        JsonValue::Array {
                            values: vec![JsonValue::Integer { value: 1 }, JsonValue::Null],
                        },
                    ),
                ]),
            })
        );
    }

    #[test]
    fn returns_none_for_blank_or_malformed_json() {
        for input in ["", " \n\t", "{not json", "true trailing"] {
            assert_eq!(parse_json(input.to_owned()), None);
        }
    }

    #[test]
    fn parses_only_top_level_objects() {
        assert_eq!(
            parse_json_object(" {\"name\":\"value\"} ".to_owned()),
            Some(HashMap::from([(
                "name".to_owned(),
                JsonValue::String {
                    value: "value".to_owned(),
                },
            )]))
        );
        assert_eq!(parse_json_object("[1,2]".to_owned()), None);
    }

    #[test]
    fn identifies_json_value_types_from_text() {
        assert!(is_json_object(" {}".to_owned()));
        assert!(is_json_array(" [] ".to_owned()));
        assert!(is_json_string(" \"value\" ".to_owned()));
        assert!(is_json_number(" -1.5e2 ".to_owned()));
        assert!(is_json_boolean(" true ".to_owned()));
        assert!(is_json_null(" null ".to_owned()));

        assert!(!is_json_object("[]".to_owned()));
        assert!(!is_json_boolean("not-json".to_owned()));
    }
}
