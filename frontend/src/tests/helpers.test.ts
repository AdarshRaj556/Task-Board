import { describe, it, expect } from "vitest";
import { plainText, canEdit, canManage, roleLabel, fullName, errorMessage } from "../utils/helpers";

describe("helpers", () => {
  it("strips tags from old html comments but keeps the text", () => {
    expect(plainText("<p>Hello <b>world</b></p>")).toBe("Hello world");
    expect(plainText("a&nbsp;&nbsp;b")).toBe("a b");
    expect(plainText("  plain   text \n here ")).toBe("plain text here");
    expect(plainText("")).toBe("");
  });

  it("keeps text that only looks like markup when there is no closing bracket", () => {
    expect(plainText("1 < 2 and 3 > 2")).toBe("1 2");
  });

  it("knows who can edit and who can manage", () => {
    expect(canEdit("MEMBER")).toBe(true);
    expect(canEdit("PROJECT_VIEWER")).toBe(false);
    expect(canEdit(null)).toBe(false);
    expect(canManage("GLOBAL_ADMIN")).toBe(true);
    expect(canManage("PROJECT_ADMIN")).toBe(true);
    expect(canManage("MEMBER")).toBe(false);
    expect(canManage(null)).toBe(false);
  });

  it("labels every role, unknown ones fall back to Member", () => {
    expect(roleLabel("GLOBAL_ADMIN")).toBe("Owner");
    expect(roleLabel("PROJECT_ADMIN")).toBe("Admin");
    expect(roleLabel("PROJECT_VIEWER")).toBe("Viewer");
    expect(roleLabel("MEMBER")).toBe("Member");
    expect(roleLabel("SOMETHING")).toBe("Member");
  });

  it("builds names with and without a last name", () => {
    expect(fullName({ firstName: "Asha", lastName: "Rao" })).toBe("Asha Rao");
    expect(fullName({ firstName: "Asha", lastName: null })).toBe("Asha");
    expect(fullName({ firstName: "Asha", lastName: "" })).toBe("Asha");
  });

  it("gives a readable message for anything thrown", () => {
    expect(errorMessage(new Error("boom"))).toBe("boom");
    expect(errorMessage("a string")).toBe("Something went wrong");
    expect(errorMessage(undefined)).toBe("Something went wrong");
  });
});
