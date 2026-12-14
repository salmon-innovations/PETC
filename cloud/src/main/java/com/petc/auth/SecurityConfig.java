package com.petc.auth;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import com.petc.hardware.HardwareLockFilter;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class SecurityConfig {

    private final JwtAuthFilter jwtAuthFilter;

    public SecurityConfig(JwtAuthFilter jwtAuthFilter) {
        this.jwtAuthFilter = jwtAuthFilter;
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http, HardwareLockFilter hardwareLockFilter) throws Exception {
        http
            .csrf(csrf -> csrf.disable())
            .sessionManagement(sm -> sm.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/api/auth/**", "/actuator/health/**").permitAll()
                // Center-key authenticated — no JWT; validated inside each controller
                .requestMatchers("/api/submissions/**").permitAll()
                .requestMatchers("/api/registry/**").permitAll()
                .requestMatchers("/api/photos/**").permitAll()
                .requestMatchers("/api/lanes/me", "/api/lanes/me/quota").permitAll()
                .requestMatchers("/api/ltms/technicians/me").permitAll()
                .requestMatchers("/api/hardware-lock/unlock").permitAll()
                .requestMatchers("/api/payments/paymongo/webhook").permitAll()
                .requestMatchers("/api/billing/me", "/api/billing/me/**").permitAll()
                // EXACT path, never /api/wallet/**: the rest of /api/wallet is
                // super-admin-only, and a wildcard here would expose every
                // center's balance and the top-up endpoint to an unauthenticated
                // caller. This must stay above the authenticated() catch-all.
                .requestMatchers("/api/wallet/me").permitAll()
                .anyRequest().authenticated()
            )
            .addFilterBefore(jwtAuthFilter, UsernamePasswordAuthenticationFilter.class)
            .addFilterAfter(hardwareLockFilter, JwtAuthFilter.class);
        return http.build();
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }
}
