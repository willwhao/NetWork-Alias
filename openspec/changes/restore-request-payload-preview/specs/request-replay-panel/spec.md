## ADDED Requirements

### Requirement: Dedicated Replay sub-tab for request editing

The request content Tab SHALL provide a "重发" (Replay) sub-tab separate from Preview, containing editable Method (via other tabs), Query, Headers, and Body for resending.

#### Scenario: User opens Replay sub-tab

- **WHEN** user selects Request content → 重发 sub-tab
- **THEN** the panel shows Query String Parameters and Request Body sections with edit toggles and a "重新发送" action button

#### Scenario: User edits query on Replay tab

- **WHEN** user clicks "编辑参数", changes `pageSize` from 10 to 20, and clicks "重新发送"
- **THEN** the resent request URL includes `pageSize=20`

### Requirement: Replay execution preserves CORS-safe behavior

Resend SHALL execute via XHR in the inspected page with `withCredentials: false` and sanitized headers, as implemented in 1.7.0.

#### Scenario: Cross-origin API resend

- **WHEN** user resends a cross-origin request (e.g. page :80 to API :8080) without Cookie dependency
- **THEN** the request succeeds when the server allows CORS with Bearer token headers

#### Scenario: Concurrent resend blocked

- **WHEN** user clicks "重新发送" while a previous resend is in flight
- **THEN** the panel shows a busy state and does not start a second concurrent resend

### Requirement: Draft sync does not wipe data from readonly views

When synchronizing draft from DOM, the system SHALL only write back values from active edit controls (`.replay-kv-row` inputs, body textarea), never from readonly preview sections.

#### Scenario: User switches from Replay to Preview

- **WHEN** user edited query params on Replay tab then switches to Preview sub-tab
- **THEN** draft retains edited values for subsequent resend; Preview still shows original captured record data

### Requirement: Resend remains available on General and Request Headers tabs

The "重新发送" button SHALL remain visible on 概要 and 请求头 tabs without requiring the Replay sub-tab.

#### Scenario: Quick resend from General tab

- **WHEN** user is on 概要 tab and clicks "重新发送" without visiting Replay sub-tab
- **THEN** the request is resent using the current draft (defaulting to captured values)
