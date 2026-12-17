package com.portal.backend.auth;

/**
 * Account role. SUPER_ADMIN sees and manages everything. TEST_MANAGER and TESTER only see the projects
 * they are members of; inside a project, the member's project role decides what they can do.
 */
public enum Role {
    SUPER_ADMIN,
    TEST_MANAGER,
    TESTER
}
