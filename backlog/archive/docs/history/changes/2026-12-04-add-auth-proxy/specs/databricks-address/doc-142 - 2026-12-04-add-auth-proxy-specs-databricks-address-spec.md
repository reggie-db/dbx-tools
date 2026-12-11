---
id: doc-142
title: 2026-12-04-add-auth-proxy - specs/databricks-address/spec
type: specification
created_date: '2026-12-11T22:44:46Z'
updated_date: '2026-12-11T22:58:38Z'
---
> Imported supporting material for [TASK-9](../../../../../../tasks/task-9%20-%202026-12-04-add-auth-proxy.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Turns Databricks URLs into typed addresses (workspace, account, or app, plus an optional workspace object) and builds workspace object links from them. Auth proxying uses an address to select exactly one configured profile, so no caller hand-maps hosts, ids, or links.

## ADDED Requirements

### Requirement: Databricks host classification

The system SHALL classify an HTTPS URL as a workspace, account, or app upstream, or as not-Databricks. The result SHALL include the cloud, the normalized origin, and the workspace id when the host encodes it. Classification SHALL be a pure function of the URL and SHALL NOT perform network calls.

#### Scenario: AWS workspace host

- **WHEN** the URL is `https://dbc-1a2b3c4d-5e6f.cloud.databricks.com/api/2.0/clusters/list`
- **THEN** the upstream kind is workspace, the cloud is AWS, the origin is `https://dbc-1a2b3c4d-5e6f.cloud.databricks.com`, and the workspace id is absent

#### Scenario: Azure workspace host encodes the workspace id

- **WHEN** the URL host is `adb-1234567890123456.7.azuredatabricks.net`
- **THEN** the upstream kind is workspace, the cloud is Azure, and the workspace id is `1234567890123456`

#### Scenario: GCP workspace host

- **WHEN** the URL host is `1234567890123456.7.gcp.databricks.com`
- **THEN** the upstream kind is workspace, the cloud is GCP, and the workspace id is `1234567890123456`

#### Scenario: Account console host

- **WHEN** the URL host is `accounts.cloud.databricks.com`, `accounts.azuredatabricks.net`, or `accounts.gcp.databricks.com`
- **THEN** the upstream kind is account, the cloud matches the domain, and no workspace id is reported

#### Scenario: AWS Databricks App host

- **WHEN** the URL is `https://ai-transformation-queue-7474644928866155.aws.databricksapps.com/`
- **THEN** the upstream kind is app, the app name is `ai-transformation-queue`, the workspace id is `7474644928866155`, the cloud is AWS, and the tier is production

#### Scenario: Azure Databricks App host with a shard

- **WHEN** the URL host is `gtm-analytics-2548836972759138.18.azure.databricksapps.com`
- **THEN** the upstream kind is app, the app name is `gtm-analytics`, the workspace id is `2548836972759138`, the cloud is Azure, and the shard is `18`

#### Scenario: GCP Databricks App host

- **WHEN** the URL host is `app-audience-builder-8259558401793270.gcp.databricksapps.com`
- **THEN** the upstream kind is app, the app name is `app-audience-builder`, the workspace id is `8259558401793270`, and the cloud is GCP

#### Scenario: Non-production Databricks App tier

- **WHEN** the URL host is `murmur-6051921418418893.staging.aws.databricksapps.com`
- **THEN** the upstream kind is app, the cloud is AWS, the tier is staging, and the workspace id is `6051921418418893`

#### Scenario: Unrecognized databricksapps.com shape

- **WHEN** the URL host ends in `.databricksapps.com` but its first label has no trailing numeric workspace id
- **THEN** the upstream kind is app with no app name or workspace id, so profile matching relies on configured overrides or exact origin

#### Scenario: App referenced through the workspace console

- **WHEN** the URL is `https://8259550397534943.3.gcp.databricks.com/apps/central-acc-rev-elastic-report`
- **THEN** the upstream kind is workspace, the cloud is GCP, the workspace id is `8259550397534943`, and the address names object kind app with id `central-acc-rev-elastic-report`

#### Scenario: Workspace id from the console query parameter

- **WHEN** the URL is `https://dbc-1a2b3c4d-5e6f.cloud.databricks.com/jobs/123?o=1234567890123456`
- **THEN** the workspace id is `1234567890123456` and the address names object kind job with id `123`

#### Scenario: Non-Databricks host

- **WHEN** the URL host is `example.com` or uses plain HTTP to a Databricks domain
- **THEN** the URL is classified as not-Databricks

### Requirement: Workspace object links

The system SHALL build a workspace UI link from an address or host plus an object kind and identifier. Kinds come from one shared table, for example job, pipeline, warehouse, cluster, dashboard, Genie space, query, experiment, app, serving endpoint, notebook, and Unity Catalog objects. Identifiers SHALL be URL-encoded. An unknown kind or a missing host SHALL produce no link rather than a guessed one.

#### Scenario: Job link

- **WHEN** a link is built for kind job, id `123`, host `adb-2548836972759138.18.azuredatabricks.net`
- **THEN** the link is `https://adb-2548836972759138.18.azuredatabricks.net/jobs/123`

#### Scenario: Unity Catalog table link

- **WHEN** a link is built for kind table and name `main.sales.orders`
- **THEN** the link path is `/explore/data/main/sales/orders`

#### Scenario: Named app link

- **WHEN** a link is built for kind app and name `lens-iq`
- **THEN** the link path is `/apps-v2/app/lens-iq/overview`

#### Scenario: Unknown kind

- **WHEN** a link is requested for a kind that the shared table does not contain
- **THEN** no link is returned

#### Scenario: Round trip

- **GIVEN** a link built for any table kind whose path is identifier-specific
- **WHEN** that link is parsed as an address
- **THEN** the address names the same kind and identifier

### Requirement: Shared classification across dbx-tools

Every dbx-tools package that classifies a Databricks host, derives a workspace id from a host, or builds a workspace object link SHALL use the shared address module. Individual packages SHALL NOT repeat suffix checks, exact-host comparisons, digit-run extraction, or object path literals.

#### Scenario: Auth target inference for an Azure account host

- **GIVEN** a profile with host `https://accounts.azuredatabricks.net` and an account id
- **WHEN** `@dbx-tools/auth` infers the profile's target
- **THEN** the target is account, the same result as for `accounts.cloud.databricks.com`

#### Scenario: Workspace id fallback uses the shared rule

- **GIVEN** no workspace id is configured and the host is `dbc-1a2b3c4d-5e6f.cloud.databricks.com` or a private-link name containing a long digit run
- **WHEN** dbx-tools derives the workspace id from the host
- **THEN** no workspace id is reported, while `adb-2548836972759138.18.azuredatabricks.net` yields `2548836972759138`

#### Scenario: MLflow experiment link

- **WHEN** the Mastra plugin builds an experiment viewer link for experiment `42` on a workspace host
- **THEN** the link comes from the shared object table and equals `<host>/ml/experiments/42`

#### Scenario: Auth gate trusts Databricks App origins

- **GIVEN** the auth gate runs in a Databricks App environment
- **WHEN** a request's origin is an HTTPS Databricks App host on any cloud or tier
- **THEN** the origin is trusted under the same rule the classifier applies, and a host such as `evil-databricksapps.com` is not trusted

### Requirement: Configured upstream overrides

The system SHALL let configuration declare additional upstream hosts. Examples are custom DNS names, private-link hosts, and the unified login host. Each declared host carries an explicit kind, workspace id, and profile. A declared host SHALL take precedence over built-in classification.

#### Scenario: Private-link alias

- **GIVEN** configuration declares `dbx.internal.example.com` as a workspace upstream for profile `prod`
- **WHEN** a request targets `https://dbx.internal.example.com/api/2.0/jobs/list`
- **THEN** the upstream is a workspace bound to profile `prod`

### Requirement: Deterministic profile matching

The system SHALL select a profile for an upstream in this order: a static profile when one is configured; an explicit route rule; an exact origin match against configured profile hosts; a workspace id match against configured profile workspace ids. Match keys SHALL use only secret-free profile summaries.

#### Scenario: App matched by workspace id

- **GIVEN** profile `FEVM-AI-TRANSFORMATION` has workspace id `7474644928866155` and no other profile does
- **WHEN** the upstream is the app `ai-transformation-queue-7474644928866155.aws.databricksapps.com`
- **THEN** the selected profile is `FEVM-AI-TRANSFORMATION`

#### Scenario: Workspace matched by host

- **GIVEN** exactly one profile has host `https://dbc-1a2b3c4d-5e6f.cloud.databricks.com`
- **WHEN** the upstream origin is that host
- **THEN** that profile is selected

#### Scenario: Static profile wins

- **GIVEN** the proxy is configured with a static profile `dev`
- **WHEN** any allowed upstream is resolved
- **THEN** profile `dev` is selected without consulting host or workspace id matches

### Requirement: Matching fails closed

The system SHALL report an unresolved upstream instead of choosing a profile when no rule matches or when more than one profile matches at the same precedence level. It SHALL NOT fall back to the `DEFAULT` profile or to the Databricks CLI default profile. The error SHALL name the upstream and the candidate profiles without exposing secrets.

#### Scenario: Ambiguous workspace id

- **GIVEN** two profiles share workspace id `7474644928866155` with different auth types
- **WHEN** the app upstream for that workspace is resolved without an explicit rule
- **THEN** resolution fails with an ambiguity error that lists both profile names

#### Scenario: Unknown workspace

- **GIVEN** no profile host or workspace id matches the upstream
- **WHEN** the upstream is resolved
- **THEN** resolution fails with an unmatched-upstream error and no request is sent with credentials
