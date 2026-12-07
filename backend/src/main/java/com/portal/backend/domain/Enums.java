package com.portal.backend.domain;

/** Small enums shared by the workflow entities. */
public final class Enums {
    private Enums() {
    }

    public enum Priority { CRITICAL, HIGH, MEDIUM, LOW }

    public enum CaseStatus { ACTIVE, ARCHIVED }

    public enum RunStatus { NOT_STARTED, IN_PROGRESS, COMPLETED }

    public enum Result { UNTESTED, PASSED, FAILED, BLOCKED, SKIPPED, RETEST }
}
