package com.petc.hardware;

import com.petc.auth.AuthException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/** Requires the approved workstation identity before any center-key operation. */
@Component
public class HardwareLockFilter extends OncePerRequestFilter {
    private final HardwareLockService locks;
    public HardwareLockFilter(HardwareLockService locks) { this.locks = locks; }
    @Override protected boolean shouldNotFilter(HttpServletRequest request) {
        return request.getHeader("X-Center-Key") == null || request.getRequestURI().equals("/api/hardware-lock/unlock");
    }
    @Override protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain) throws IOException, jakarta.servlet.ServletException {
        try { locks.requireBoundDevice(request.getHeader("X-Center-Key"), request.getHeader("X-PETC-Device-Id")); chain.doFilter(request, response); }
        catch (AuthException e) { response.sendError(HttpStatus.LOCKED.value(), e.getMessage()); }
    }
}
