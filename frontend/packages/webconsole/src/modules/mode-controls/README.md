# Mode and valve controls

`ModeControlsModule.tsx` displays the controller's reported mode and valve
states and submits operator requests through `UIController`. It includes mode
transition checks, manual valve controls, Fire timing fields (microseconds),
pending/recent request feedback, and client-side validation.

The module does not treat a sent or accepted request as a state change.
Displayed state follows controller reports; command acceptance does not prove
physical actuation. Frontend transition rules are policy for the console, not
stand-side interlocks. SAFE must not be interpreted as closing every valve.
Viewers receive a read-only placeholder in the dashboard renderer.

`ModeControlsModule.module.css` owns the panel's responsive controls and
status styles. See [`CONTROL_PANELS.md`](../CONTROL_PANELS.md) for behavior
and [`../../controller/README.md`](../../controller/README.md) for request,
report, and provider details.
