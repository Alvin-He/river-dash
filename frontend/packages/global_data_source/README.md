# Global Data Table

This is the shared typed topic table and network transport for River Dash.

See [#Usage](#usage) for usage instructions. See [#Documentation](#documentation)
for how to access the docs.

# Installation

To install this package, add:

```
	"@river-dash/global-data-source": "^2.0.0"
```

to the consuming package/application's `package.json`.

Then run `npm install`.

# Compilation

run `npm run build -w @river-dash/global-data-source` from `frontend/` (or run
`npm run build` from this package directory) to compile TypeScript into `dist/`.

You **must** compile the package before importing it.

# Documentation

To generate API documentation, run `npm run doc` from this package directory.

Then open [docs/index.html](./docs/index.html) in your browser of choice
to see the documentation

# Usage:

Global Data table is based on the concept of a Publisher / Subscriber
architecture. A more specific form of Observer.

A Publisher publishes a Topic. And a Subscriber subscribes to that
topic and reads (or write) data from(to) it.

### Topic

A topic is some piece of data referenced by a name. A topic points to a piece
of typed data. Then this piece of data can be read and written to by the
subscribers. Once the subscribers have finished writing, they can notify all
other topics and remote peers that a root topic has changed.

A root topic is a unit that is updated all at once. A topic can reference the
root topic or any one if it's internal fields. For example: a root topic `root`
can contain fields `gus` and `cruz`. If an update were to be received for the
`root` topic, then both `gus` and `cruz` topics would thinks that they have
received an update. An update can only be attached to the root topic. If say
`gus` is updated but `cruz` didn't change. But `gus` notifies that it has
updated. Then all topics under the root topic will receive an update notification
that they may have new data. Including `cruz`, even though their underlying data
didn't change at all.

#### Why use a Topic over JS primitives or REACT mechanisms:

1. Network-enabled topics are propagated through the configured transport. This
   allows:
   - UI state can be shared across connected devices
   - Sharing application state beyond a single browser session
   - Coordinating windows/devices through the topic transport without needing
     complex custom logic every time.
   - Broadcast updates to connected peers (useful for logs or announcements)

2. You don't have to worry about the representation of data. Anything
   published over a Topic can represent practically all data structures. So as
   long as you use the provided interfaces (see Types documentation), you will
   be providing valid data to all GDT consumers.

3. Network Serialization/Deserialization is all handled. The topic
   system performs serialization, deserialization and type/range checks.
   Additionally GDT also provides URI similar style aliasing that allows easy
   configuration for what data you want to access.

There are obviously some drawbacks to this architecture, namely:

1. Everything is over the network. So you are incurring a small network
   cost if you update a piece of data. (You may set `is_local` to true to make
   a topic local to the current session only. Therefore removing this cost).
2. You are writing more code, and also wrapping data in more objects.
   These actions introduce a performance penalty. In the grand scheme
   of things it's not much. But it will eventually add up if you are
   say updating an topic in a hot loop non stop.

Please prefer to use a topic over other mechanisms of data passing if
you are going beyond the UI Module boundary. With in a singular UI
module, prefer to use JS native types or REACT native mechanisms to pass data when possible.

### DataTypes

Each Topic have a string [URI like alias](./src/topic/uri-alias-spec.md) and a [`Temporal.Instant`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Temporal/Instant) time stamp.
The topic represents some piece of data. The available data types
are:

| Name                | Purpose                               |
| ------------------- | ------------------------------------- |
| `U16`, `U32`, `U64` | Unsigned Integers                     |
| `I16`, `I32`, `I64` | Signed Integers                       |
| `F32`, `F64`        | Floating Point Decimals               |
| `Message`           | Textual / JSON Data                   |
| `Enum`              | Enumeration with named discriminants  |
| `ADT`               | Tagged Union with named Data variants |
| `Group`             | A collection of Data                  |
| `Record`            | A structured collection of Data       |

`ADT`, `Group` and `Record` may contain any types listed above.
That means you can have a `Group` of a `Group` and `ADT`. With the
sub-`Group` containing a bunch of `F32`s.

All of the numerical types also have checked(constrained) write
methods. Use them to make sure you are not writing a number to a topic
outside of it's representable range.

See documentation for `types.ts` for more information.

### GlobalDataTable - `GDT`

The `GlobalDataTable` is a registry of all topics that exists. There is
a global instance (singleton) called `GDT`. You call methods on this
singleton in order to get / initialize topics.

Topics are "declared" across the network when it is initially created.
A declared topic may not have data yet. Which could cause topic resolution to
fail. Once a topic is initialized with data, then you can open them either 
through traversing the type tree or using URI aliasing.
