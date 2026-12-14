# Carteskyj MQ-550 v2.1 — reverse-engineering result

`CarteskyjMQ-550v2.1.exe` is a 32-bit, native Visual Basic 6 program. It is
not a .NET executable and does not carry a recoverable copy of its original
`.vbp`, `.frm`, or `.bas` source files. The original source was not found in
this workspace.

## Recovered application structure

The compiled VB6 project is named `CarteskyjMQ550` and has form `frmMain`.
Recovered controls include `MSComm`, `Timer1`, `Timer2`, `txtHC`, `txtCO`,
`txtCO2`, `txtO2`, `txtNO`, `txtA`, `txtRPM`, `txtOilTemp`, `txtPlate`,
`cmdSave`, and port/test/control menu items. Recovered procedure names are
`Main`, `Wait`, `SendCommand`, and `TransferToETCIT`.

The exact original event-handler source and identifiers cannot be regenerated
from a native VB6 binary without loss. `mq550_protocol_reconstructed.bas` is
a clean, functional reconstruction of the confirmed device protocol, and is
explicitly not represented as the vendor's original source.

## MQ-550 wire protocol

- Serial: 9600 baud, 8 data bits, no parity, 1 stop bit.
- Open a fresh serial connection and send one byte: `03`.
- A successful response is 17 bytes: `06`, seven big-endian unsigned 16-bit
  values, then a big-endian unsigned 16-bit checksum.
- Field order: HC ppm, CO %, CO2 %, O2 %, NO ppm, RPM, lambda ×100.
- Checksum: `(0x06 + sum(all seven raw values)) AND 0xFFFF`.
- `15` denotes busy/unavailable. A tested MQ-550 needs the port reopened
  before the next measurement request.

## MSCOMM32.OCX finding and repair

The required `MSCOMM32.OCX` is already present at
`PETCSystemClientv2.0.15\OCXs\MSCOMM32.OCX`; its Microsoft signature is
valid and its SHA-256 is
`51A1D6812E445C26C71465E2709E6D1AD587F8513002D662CD160F424F48B37C`.

The error occurs because its 32-bit COM registration is absent. On this
64-bit Windows system it must be registered by 32-bit `SysWOW64\regsvr32`,
not the `System32` version. `register_mscomm32.ps1` verifies the exact file
and signature before registering it. Run it from an Administrator PowerShell:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\register_mscomm32.ps1
```
