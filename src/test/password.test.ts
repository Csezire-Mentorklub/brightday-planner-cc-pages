import { describe, expect, it } from "vitest";

import { passwordFormProblem, passwordMode, passwordUpdateOutcome } from "@/lib/password";

describe("password mode", () => {
  it("lets Google-only accounts set a first password", () => {
    expect(passwordMode(["google"])).toBe("set");
    expect(passwordMode(undefined)).toBe("set");
  });

  it("asks email accounts to change their password", () => {
    expect(passwordMode(["email"])).toBe("change");
    expect(passwordMode(["google", "email"])).toBe("change");
  });
});

describe("password form", () => {
  const ok = {
    mode: "change" as const,
    current: "old-secret",
    next: "new-secret",
    confirm: "new-secret",
  };

  it("accepts a valid form", () => {
    expect(passwordFormProblem(ok)).toBeNull();
  });

  it("needs the current password only when changing", () => {
    expect(passwordFormProblem({ ...ok, current: "" })).toBe("settings.currentMissing");
    expect(passwordFormProblem({ ...ok, mode: "set", current: "" })).toBeNull();
  });

  it("needs at least 8 characters", () => {
    expect(passwordFormProblem({ ...ok, next: "short", confirm: "short" })).toBe(
      "auth.passwordMin",
    );
  });

  it("needs both new passwords to match", () => {
    expect(passwordFormProblem({ ...ok, confirm: "new-secreT" })).toBe("settings.passwordMismatch");
  });
});

describe("password update errors", () => {
  it("asks for an emailed code when the server wants a fresh confirmation", () => {
    expect(passwordUpdateOutcome({ code: "reauthentication_needed" })).toEqual({
      kind: "needsCode",
    });
  });

  it("explains a wrong code, a reused password and a weak password", () => {
    expect(passwordUpdateOutcome({ code: "reauthentication_not_valid" })).toEqual({
      kind: "error",
      key: "settings.reauthWrong",
    });
    expect(passwordUpdateOutcome({ code: "same_password" })).toEqual({
      kind: "error",
      key: "settings.passwordSame",
    });
    expect(passwordUpdateOutcome({ code: "weak_password" })).toEqual({
      kind: "error",
      key: "auth.errWeak",
    });
  });

  it("falls back to the generic message", () => {
    expect(passwordUpdateOutcome({ message: "network down" })).toEqual({
      kind: "error",
      key: "common.errorGeneric",
    });
  });
});
