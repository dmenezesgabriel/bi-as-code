import { act, renderHook } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import {
  FakeSearchDocuments,
  SAMPLE_SEARCH_PAGES as PAGES,
} from "./fake-search-documents";
import { usePageIndex } from "./use-page-index";

// The index waits on its own code-split chunk as well as the documents;
// importing it up front leaves only the timing the fake controls.
beforeAll(() => import("./page-index"));

function mountedIndex(
  documents: FakeSearchDocuments,
  language?: string,
): ReturnType<typeof renderHook<ReturnType<typeof usePageIndex>, unknown>> {
  return renderHook(() => usePageIndex(documents.load, language));
}

describe("usePageIndex — find", () => {
  it("loads the documents once for a call made before any focus", async () => {
    // Arrange
    const documents = new FakeSearchDocuments(PAGES);
    const { result } = mountedIndex(documents);
    let found: readonly { id: string }[] = [];

    // Act
    const pending = act(async () => {
      const search = result.current.find("fulfilment");
      documents.release();
      found = await search;
    });
    await pending;

    // Assert
    expect(documents.loadCount).toBe(1);
    expect(found.map((match) => match.id)).toEqual(["/nested/allocation"]);
    expect(result.current.state.status).toBe("ready");
  });

  it("shares one load between concurrent calls", async () => {
    // Arrange
    const documents = new FakeSearchDocuments(PAGES);
    const { result } = mountedIndex(documents);
    let answers: readonly (readonly { id: string }[])[] = [];

    // Act
    await act(async () => {
      const calls = [
        result.current.find("weekly"),
        result.current.find("allocation"),
      ];
      documents.release();
      answers = await Promise.all(calls);
    });

    // Assert
    expect(documents.loadCount).toBe(1);
    expect(answers.map((matches) => matches.length)).toEqual([3, 1]);
  });

  it("rejects with the status line's truth when the documents fail", async () => {
    // Arrange
    const documents = new FakeSearchDocuments(PAGES);
    const { result } = mountedIndex(documents);

    // Act
    await act(async () => {
      const search = result.current.find("weekly");
      documents.fail();
      await expect(search).rejects.toThrow(/Site search is unavailable/);
    });

    // Assert
    expect(result.current.state.status).toBe("failed");
  });

  it("searches the documents of the language the page shows", async () => {
    // Arrange
    const french = [
      { id: "/revue", title: "Revue", text: "hebdomadaire", keywords: "" },
    ];
    const documents = new FakeSearchDocuments(PAGES, {
      held: false,
      byLanguage: { fr: french },
    });
    const { result } = mountedIndex(documents, "fr");

    // Act
    const matches = await result.current.find("hebdomadaire");

    // Assert
    expect(matches).toEqual([{ id: "/revue", title: "Revue" }]);
  });

  it("answers a document update with the updated documents", async () => {
    // Arrange
    const documents = new FakeSearchDocuments(PAGES, { held: false });
    const { result } = mountedIndex(documents);
    await result.current.find("weekly");

    // Act
    await act(async () => {
      documents.update([
        ...PAGES,
        { id: "/fresh", title: "Fresh", text: "weekly", keywords: "" },
      ]);
    });
    const matches = await result.current.find("fresh");

    // Assert
    expect(matches).toEqual([{ id: "/fresh", title: "Fresh" }]);
  });
});
