package com.petc.ltms;

/** Raised before any LTMS request when a center has no enabled credentials. */
public final class LtmsCenterNotEnabledException extends RuntimeException {
    public LtmsCenterNotEnabledException() {
        super("LTMS is not enabled for this center or its account is blocked");
    }
}
