import { describe, expect, it } from "vitest";

import {
  passwordFormProblem,
  passwordMode,
  passwordUpdateOutcome,
  weakPasswordKeys,
} from "@/lib/password";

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
    next: "New-secret-42",
    confirm: "New-secret-42",
  };

  it("accepts a valid form", () => {
    expect(passwordFormProblem(ok)).toBeNull();
  });

  it("needs the current password only when changing", () => {
    expect(passwordFormProblem({ ...ok, current: "" })).toBe("settings.currentMissing");
    expect(passwordFormProblem({ ...ok, mode: "set", current: "" })).toBeNull();
  });

  it("applies the new-password rules", () => {
    expect(passwordFormProblem({ ...ok, next: "Short1", confirm: "Short1" })).toBe(
      "auth.weakLength",
    );
  });

  it("needs both new passwords to match", () => {
    expect(passwordFormProblem({ ...ok, confirm: "New-secret-43" })).toBe(
      "settings.passwordMismatch",
    );
  });
});

describe("password update errors", () => {
  it("asks for an emailed code when the server wants a fresh confirmation", () => {
    expect(passwordUpdateOutcome({ code: "reauthentication_needed" })).toEqual({
      kind: "needsCode",
    });
  });

  it("explains a wrong code and a reused password", () => {
    expect(passwordUpdateOutcome({ code: "reauthentication_not_valid" })).toEqual({
      kind: "error",
      keys: ["settings.reauthWrong"],
    });
    expect(passwordUpdateOutcome({ code: "same_password" })).toEqual({
      kind: "error",
      keys: ["settings.passwordSame"],
    });
  });

  it("asks for the current password when the server requires it", () => {
    expect(passwordUpdateOutcome({ code: "current_password_required" })).toEqual({
      kind: "error",
      keys: ["settings.currentMissing"],
    });
    expect(passwordUpdateOutcome({ code: "current_password_mismatch" })).toEqual({
      kind: "error",
      keys: ["settings.currentWrong"],
    });
  });

  it("names each reason the server gives for a weak password", () => {
    expect(passwordUpdateOutcome({ code: "weak_password", reasons: ["pwned"] })).toEqual({
      kind: "error",
      keys: ["auth.weakPwned"],
    });
    expect(
      passwordUpdateOutcome({ code: "weak_password", reasons: ["length", "characters"] }),
    ).toEqual({ kind: "error", keys: ["auth.weakLength", "auth.weakCharacters"] });
  });

  it("uses the general weak password message when no known reason is given", () => {
    expect(passwordUpdateOutcome({ code: "weak_password" })).toEqual({
      kind: "error",
      keys: ["auth.errWeak"],
    });
    expect(weakPasswordKeys(["something_new"])).toEqual(["auth.errWeak"]);
  });

  it("does not call other errors a weak password", () => {
    expect(passwordUpdateOutcome({ code: "unexpected_failure" })).toEqual({
      kind: "error",
      keys: ["common.errorGeneric"],
    });
    expect(passwordUpdateOutcome({})).toEqual({ kind: "error", keys: ["common.errorGeneric"] });
  });
});
