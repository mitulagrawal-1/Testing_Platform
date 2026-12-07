package com.portal.backend.domain;

/** One step of a test case: what to do and what should happen. Stored as JSON. */
public record Step(String action, String expected) {
}
