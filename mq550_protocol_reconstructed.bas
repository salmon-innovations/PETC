Attribute VB_Name = "MQ550Protocol"
Option Explicit

' Reconstructed behavioural source, not the original vendor source.
' Evidence: MQ-550 executable metadata plus verified device captures.
' Requires the Microsoft Communications Control 6.0 (MSCOMM32.OCX).

Public Const MQ550_BAUD As Long = 9600
Public Const MQ550_SETTINGS As String = "9600,N,8,1"
Public Const MQ550_REQUEST As Byte = &H3
Public Const MQ550_ACK As Byte = &H6
Public Const MQ550_BUSY As Byte = &H15
Public Const MQ550_FRAME_BYTES As Long = 17

Public Type MQ550Reading
    HCppm As Long
    COpercent As Double
    CO2percent As Double
    O2percent As Double
    NOppm As Long
    RPM As Long
    Lambda As Double
End Type

Public Sub Configure(ByVal port As MSComm)
    port.Settings = MQ550_SETTINGS
    port.InputMode = comInputModeBinary
    port.RThreshold = MQ550_FRAME_BYTES
End Sub

Public Sub RequestMeasurement(ByVal port As MSComm)
    Dim request(0 To 0) As Byte

    ' A tested analyzer accepts one request per newly opened connection.
    If port.PortOpen Then port.PortOpen = False
    port.PortOpen = True
    request(0) = MQ550_REQUEST
    port.Output = request
End Sub

Public Function DecodeMeasurement(ByVal packet As Variant, ByRef reading As MQ550Reading) As Boolean
    Dim bytes() As Byte, values(0 To 6) As Long
    Dim i As Long, sum As Long

    bytes = packet
    If UBound(bytes) - LBound(bytes) + 1 <> MQ550_FRAME_BYTES Then Exit Function
    If bytes(LBound(bytes)) <> MQ550_ACK Then Exit Function

    sum = MQ550_ACK
    For i = 0 To 6
        values(i) = CLng(bytes(LBound(bytes) + 1 + i * 2)) * 256& + _
                    CLng(bytes(LBound(bytes) + 2 + i * 2))
        sum = sum + values(i)
    Next i
    If (sum And &HFFFF&) <> _
       (CLng(bytes(LBound(bytes) + 15)) * 256& + CLng(bytes(LBound(bytes) + 16))) Then Exit Function

    reading.HCppm = values(0)
    reading.COpercent = values(1) / 100#
    reading.CO2percent = values(2) / 100#
    reading.O2percent = values(3) / 100#
    reading.NOppm = values(4)
    reading.RPM = values(5)
    reading.Lambda = values(6) / 100#
    DecodeMeasurement = True
End Function
