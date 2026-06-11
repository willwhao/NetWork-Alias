## ADDED Requirements

### Requirement: Preview shows parsed Query String Parameters

When the request Tab is active and the Preview sub-tab is selected, the panel SHALL display URL query parameters using the JsonTree viewer when the request has query parameters and no request body.

#### Scenario: GET request with query params

- **WHEN** user selects a GET request with `?pageNum=1&pageSize=10` on Request content → Preview
- **THEN** the panel displays a "Query String Parameters" section with a collapsible JsonTree showing each parameter

#### Scenario: POST request without query params

- **WHEN** user selects a POST request with no URL query string on Request content → Preview
- **THEN** the panel does not show an empty Query section as the primary payload (body section takes precedence per content-renderer mode)

### Requirement: Preview shows parsed Request Payload as JsonTree

When the request has a JSON request body, the Preview sub-tab SHALL render the body as a collapsible JsonTree using `record.requestBody` or parsed `requestRaw`, matching Chrome Network Payload behavior.

#### Scenario: POST JSON body

- **WHEN** user selects `POST /datasets/dw` with JSON body containing `columns`, `name`, `groupId`
- **THEN** the panel displays "Request Payload" with expandable JSON tree nodes for each field and array item

#### Scenario: JSON node search available

- **WHEN** Preview displays JsonTree content for request body or query
- **THEN** the detail toolbar node search SHALL be visible and functional

### Requirement: Preview shows Form Data in Chrome-aligned format

When the request uses `multipart/form-data` or `application/x-www-form-urlencoded`, Preview SHALL use the existing Form Data renderer with parsed key-value pairs and View source support.

#### Scenario: Multipart form request

- **WHEN** user selects a request with Form Data params in HAR
- **THEN** Preview shows Form Data section with field names and values, not raw multipart text

### Requirement: Preview sub-tab does not use replay edit UI

The Preview sub-tab SHALL NOT render replay editable key-value tables or body textarea; it is read-only inspection only.

#### Scenario: User on Preview sub-tab

- **WHEN** user is on Request content → Preview
- **THEN** no "编辑参数" or "编辑请求体" buttons appear in the payload area
