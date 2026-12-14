# Global Data Table source

This TypeScript source builds the `@river-dash/global-data-source` workspace
package. `global_data_table.ts` coordinates local and remote topic handles;
`topic.ts` and `topic_subscription.ts` define read/write and subscription
interfaces; `types.ts` and `literals.ts` define the wire-level value types.

`network_schema.ts` validates declarations and updates,
`network_serialize.ts` encodes and decodes messages, and `network_stream.ts`
owns WebSocket transport selection and lifecycle. `tests/` covers topic
behavior, serialization, transport and connection lifecycle. Remote samples
and declarations are transport observations, not guarantees of freshness or
delivery. See the package [`README.md`](../README.md) for build and API usage,
and [`docs/DATA_SOURCES.md`](../../../../docs/DATA_SOURCES.md) for webconsole
integration behavior.
