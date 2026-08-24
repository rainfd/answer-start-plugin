# DSH answer-start plugin

This directory stores the validated source for the DSH answer-start button.
The runtime implementation is currently active as dynamic Cordis plugin
`ansup-1/pkg-12`. The client code in `answer-start-plugin.js` contains the
fixed behavior: it resolves the first `assistant-step` in the same turn and
scrolls the real conversation scrollport to that node.

The installed DSH package is a published artifact, not the upstream Git
checkout, so this repository records the implementation for later integration
into the DSH source tree.
