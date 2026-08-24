# Error contract

Handled failures use one envelope:

```json
{
  "error": {
    "code": "INVALID_REQUEST",
    "message": "Invalid input.",
    "fields": [
      { "path": "email", "message": "Invalid email address." }
    ]
  },
  "requestId": "6a790dc8-907b-44a6-b20d-13a14a59ad20"
}
```

`fields` appears only for safe structured validation errors. Paths contain field names and numeric array indexes, never submitted values. Error codes are stable machine-readable identifiers; messages are suitable for display but clients should branch on codes.
