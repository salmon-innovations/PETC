variable "aws_profile" {
  type    = string
  default = "salmon-innovations"
}

variable "invoice_email_sender" {
  type = object({
    address      = string
    identity_arn = string
  })
  default = null
}
