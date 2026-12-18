# cold-start

`coldStart()`, which the Effect Worker wraps its `makeFetchHandler` fetch in. effect-cf builds the layer in the isolate's first request; a request awaiting that build would be cancelled by workerd as hung, so later requests wait on their own timer until the fetch effect calls `built()` (a failed build lets the next request build).
