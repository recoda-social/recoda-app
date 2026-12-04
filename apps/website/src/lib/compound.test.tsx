// @vitest-environment jsdom
import "#/test/setup";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { createCompoundContext, defineCompound, defineVariants } from "./compound";

const [SampleContext, useSample] = createCompoundContext<{
  state: { count: number };
  actions: { increment: () => void };
  meta: { label: string };
}>("useSample は SampleProvider の中で使う");

function Count() {
  const { state, meta } = useSample();
  return (
    <span>
      {meta.label}: {state.count}
    </span>
  );
}

function Frame({ children }: { children: ReactNode }) {
  return <div>{children}</div>;
}

// 固定の文言は props で受け取ってよい。
function Footer({ submitLabel }: { submitLabel: string }) {
  return <button type="submit">{submitLabel}</button>;
}

// 状態を注入するパーツは、boolean や関数の props を受け取ってよい。
function SampleProvider({
  disabled,
  onSubmit,
  children,
}: {
  disabled?: boolean;
  onSubmit: () => void;
  children: ReactNode;
}) {
  return (
    <SampleContext
      value={{
        state: { count: 0 },
        actions: { increment: onSubmit },
        meta: { label: String(disabled) },
      }}
    >
      {children}
    </SampleContext>
  );
}

// 外部のライブラリの部品の代わり。DOM の props を受け取る。
function Trigger({ onClick, disabled }: { onClick?: () => void; disabled?: boolean }) {
  return <button type="button" onClick={onClick} disabled={disabled} />;
}

// boolean の prop で構成を切り替えてしまっているパーツ。
function Header({ compact }: { compact?: boolean }) {
  return <header>{compact ? null : <h1>見出し</h1>}</header>;
}

// actions を props で受け取ってしまっているパーツ。
function Submit({ onSubmit }: { onSubmit: () => void }) {
  return <button type="button" onClick={onSubmit} />;
}

function Decorative({ variant }: { variant: "coast" | "dusk" }) {
  return <span aria-hidden="true">{variant}</span>;
}

function Labeled({ variant, label }: { variant: "coast" | "dusk"; label: string }) {
  return (
    <span role="img" aria-label={label}>
      {variant}
    </span>
  );
}

// boolean の prop で振る舞いを切り替えてしまっている変種。
function Art({ decorative }: { decorative?: boolean }) {
  return <span aria-hidden={decorative} />;
}

describe("createCompoundContext", () => {
  it("Provider の中では context の値を返す", () => {
    const { getByText } = render(
      <SampleContext
        value={{ state: { count: 3 }, actions: { increment: () => {} }, meta: { label: "回数" } }}
      >
        <Count />
      </SampleContext>,
    );
    expect(getByText("回数: 3")).toBeTruthy();
  });

  it("Provider の外で hook を呼ぶと例外を投げる", () => {
    // React が描画中の例外を console.error に出すので、テストの出力から外す。
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Count />)).toThrow("useSample は SampleProvider の中で使う");
    consoleError.mockRestore();
  });
});

describe("defineCompound", () => {
  it("children・固定の値の props を受け取るパーツと、Provider と、ライブラリの部品をまとめられる", () => {
    const Sample = defineCompound({ Provider: SampleProvider, Frame, Count, Footer }, { Trigger });
    expect(Sample.Count).toBe(Count);
    expect(Sample.Trigger).toBe(Trigger);
  });

  it("boolean の props を受け取るパーツは型エラーになる", () => {
    // @ts-expect-error パーツは boolean の props を受け取れない
    defineCompound({ Frame, Header });
  });

  it("関数の props を受け取るパーツは型エラーになる", () => {
    // @ts-expect-error パーツは関数の props を受け取れない
    defineCompound({ Frame, Submit });
  });
});

describe("defineVariants", () => {
  it("boolean の props を受け取らない変種をまとめられる", () => {
    const TrackArt = defineVariants({ Decorative, Labeled });
    expect(TrackArt.Labeled).toBe(Labeled);
  });

  it("boolean の props を受け取る変種は型エラーになる", () => {
    // @ts-expect-error 変種は boolean の props を受け取れない
    defineVariants({ Decorative, Art });
  });
});

describe("createCompoundContext の値の契約", () => {
  it("state に関数を置くと、型エラーになる", () => {
    type StateWithFunction = {
      state: { open: boolean; toggle: () => void };
      actions: { close: () => void };
      meta: object;
    };
    // @ts-expect-error state.toggle は関数なので、actions に置く
    const result = createCompoundContext<StateWithFunction>("x");
    expect(result).toHaveLength(2);
  });

  it("actions に関数以外を置くと、型エラーになる", () => {
    type ActionsWithValue = {
      state: { open: boolean };
      actions: { count: number; close: () => void };
      meta: object;
    };
    // @ts-expect-error actions.count は関数でないので、state に置く
    const result = createCompoundContext<ActionsWithValue>("x");
    expect(result).toHaveLength(2);
  });

  it("meta には ref やライブラリのインスタンス（関数を含む）を置ける", () => {
    type WithInstance = {
      state: { items: Array<{ id: string }> };
      actions: Record<string, never>;
      meta: { toaster: () => void; inputRef: { current: null } };
    };
    expect(createCompoundContext<WithInstance>("x")).toHaveLength(2);
  });
});
