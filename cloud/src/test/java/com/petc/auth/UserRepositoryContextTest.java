package com.petc.auth;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Starts the real Spring Data repository factory.  This catches invalid
 * derived-property paths during application-context initialization rather
 * than after an ECS deployment has started.
 */
@DataJpaTest(properties = {
        "spring.flyway.enabled=false",
        "spring.jpa.hibernate.ddl-auto=create-drop"
})
class UserRepositoryContextTest {

    @Autowired
    private UserRepository userRepository;

    @Test
    void repositoryContextStartsWithTenantIdAssociationQuery() {
        assertThat(userRepository).isNotNull();
    }
}
