package com.petc.auth;

import com.petc.tenant.Tenant;
import jakarta.persistence.*;

import java.time.OffsetDateTime;
import java.util.Set;
import java.util.UUID;

@Entity
@Table(name = "users")
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "tenant_id", nullable = false)
    private Tenant tenant;

    @Column(nullable = false)
    private String email;

    @Column(name = "password_hash", nullable = false)
    private String passwordHash;

    @Column(name = "full_name", nullable = false)
    private String fullName;

    @Column(nullable = false)
    private boolean active = true;

    @Column(name = "last_login_at")
    private OffsetDateTime lastLoginAt;

    @ManyToMany(fetch = FetchType.EAGER)
    @JoinTable(
            name = "user_roles",
            joinColumns = @JoinColumn(name = "user_id"),
            inverseJoinColumns = @JoinColumn(name = "role_id")
    )
    private Set<Role> roles;

    // Getters
    public UUID getId() { return id; }
    public Tenant getTenant() { return tenant; }
    public UUID getTenantId() { return tenant.getId(); }
    public String getEmail() { return email; }
    public String getPasswordHash() { return passwordHash; }
    public String getFullName() { return fullName; }
    public boolean isActive() { return active; }
    public OffsetDateTime getLastLoginAt() { return lastLoginAt; }
    public Set<Role> getRoles() { return roles; }

    public void recordLogin(OffsetDateTime timestamp) { this.lastLoginAt = timestamp; }

    /** Update the fields an operator is allowed to manage for their own account. */
    public void updateProfile(String email, String fullName) {
        this.email = email;
        this.fullName = fullName;
    }

    /** The plaintext password never leaves the authentication service. */
    public void changePasswordHash(String passwordHash) { this.passwordHash = passwordHash; }

    public String getPrimaryRole() {
        return roles.stream()
                .map(Role::getName)
                .findFirst()
                .orElse("operator");
    }
}
