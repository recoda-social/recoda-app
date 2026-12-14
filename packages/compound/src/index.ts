import { createContext, use } from "react";
import type { Context, ReactNode } from "react";

// vercel-composition-patterns の compound components を、型で守らせるための補助関数。
// React のアプリ（website、これから作る React Native のモバイル）で共有する。DOM に依存しない。
// context はこのファイルの createCompoundContext からだけ作る（lint-config の no-restricted-imports で強制している）。

/** compound components が共有する context の値。state・actions・meta の 3 つに分ける。 */
export type CompoundContextValue<State, Actions, Meta> = {
  state: State;
  actions: Actions;
  meta: Meta;
};

type ContextValueShape = CompoundContextValue<object, object, object>;

/**
 * 関数でない値。関数は apply・call・bind を持つので、それらを持たない値として表す。
 * 型の引数（FavoriteDialog の T など）にも、この型を制約として付けられる。
 */
export type NotFunction =
  | string
  | number
  | boolean
  | bigint
  | symbol
  | null
  | undefined
  | (object & { apply?: never; call?: never; bind?: never });

/**
 * context の値の契約（state-context-interface）。
 * state は描画に使う値だけを持ち、関数を置かない。actions は操作だけを持ち、関数以外を置かない。
 * meta（ref、ライブラリのインスタンス、固定の設定）は縛らない。
 */
type ContextValueContract<Value extends ContextValueShape> = {
  // 外から来る値の辞書ではなく、state の各キーに「関数でない」という制約をかけるための型なので、値が和でよい。
  // oxlint-disable-next-line quality/no-unsafe-dictionary-type
  state: Record<keyof Value["state"], NotFunction>;
  actions: { [Key in keyof Value["actions"]]: (...args: never) => void };
  meta: object;
};

/**
 * compound components の context と、それを読む hook を作る。
 * 値の型は state・actions・meta の 3 つを持つものに限る（state-context-interface）。
 *
 * 戻り値は [context, hook] の 2 つ。hook は Provider の外で呼ばれたら例外を投げる。
 * Provider の外での呼び出しはプログラマーの誤りなので、値として返さない（docs/adr/0009-errors-as-values-with-errore.md）。
 *
 * @param outsideProviderMessage hook が Provider の外で呼ばれたときの例外のメッセージ。
 */
export function createCompoundContext<
  Value extends ContextValueShape & ContextValueContract<Value>,
>(outsideProviderMessage: string): readonly [Context<Value | null>, () => Value] {
  const CompoundContext = createContext<Value | null>(null);

  function useCompoundContext(): Value {
    const value = use(CompoundContext);
    if (!value) {
      throw new Error(outsideProviderMessage);
    }
    return value;
  }

  return [CompoundContext, useCompoundContext];
}

type AnyComponent = (props: never) => ReactNode;

type PropsOf<Component> = Component extends (props: infer Props) => ReactNode
  ? NonNullable<Props>
  : never;

/** 省略できる boolean も含めて、boolean の prop か。 */
type IsBooleanProp<Value> = [NonNullable<Value>] extends [never]
  ? false
  : [NonNullable<Value>] extends [boolean]
    ? true
    : false;

/** 関数の prop か。 */
type IsFunctionProp<Value> = [NonNullable<Value>] extends [never]
  ? false
  : [NonNullable<Value>] extends [(...args: never) => void]
    ? true
    : false;

/** どのパーツも受け取ってよい prop の名前。 */
type AlwaysAllowedProp = "children" | "ref" | "style";

/**
 * compound のパーツが受け取ってはいけない prop の名前。
 * boolean の prop は、構成を props で切り替えることになる（avoid-boolean-props）。
 * 関数の prop は、actions を context ではなく props で渡すことになる（compound-components）。
 * 文字列や数値などの固定の値は、表示する内容の指定なので受け取ってよい。
 */
type ForbiddenPartProp<Props> = {
  [Key in keyof Props]-?: Key extends AlwaysAllowedProp
    ? never
    : IsBooleanProp<Props[Key]> extends true
      ? Key
      : IsFunctionProp<Props[Key]> extends true
        ? Key
        : never;
}[keyof Props];

/** 変種が受け取ってはいけない prop の名前。boolean の prop で振る舞いを切り替えず、変種を分ける。 */
type ForbiddenVariantProp<Props> = {
  [Key in keyof Props]-?: IsBooleanProp<Props[Key]> extends true ? Key : never;
}[keyof Props];

/**
 * 状態を注入するパーツ（名前が Provider か Root で終わるもの）は、外から状態を受け取る役目なので検査しない。
 * それ以外のパーツに禁じた prop があれば、その名前を並べたエラーの型にする。
 */
type CheckPart<Name extends string, Part> = Name extends `${string}Provider` | `${string}Root`
  ? Part
  : [ForbiddenPartProp<PropsOf<Part>>] extends [never]
    ? Part
    : `パーツ ${Name} は boolean と関数の props を受け取れない。状態と actions は context から読む（該当する prop：${ForbiddenPartProp<
        PropsOf<Part>
      > &
        string}）`;

type CheckVariant<Name extends string, Variant> = [ForbiddenVariantProp<PropsOf<Variant>>] extends [
  never,
]
  ? Variant
  : `変種 ${Name} は boolean の props を受け取れない。振る舞いが変わるなら変種を分ける（該当する prop：${ForbiddenVariantProp<
      PropsOf<Variant>
    > &
      string}）`;

type CheckedParts<Parts> = Parts & {
  [Name in keyof Parts]: CheckPart<Name & string, Parts[Name]>;
};

/**
 * パーツをまとめて、Chat.Form のように使う名前空間にする。
 * 名前が Provider か Root で終わるパーツを除き、boolean と関数の props を受け取るパーツは型エラーになる。
 *
 * @param parts 検査するパーツ。
 * @param primitives 検査しないライブラリの部品（ui-sdk の Trigger など）。DOM の props を多く持つため分けて渡す。
 */
export function defineCompound<const Parts extends Record<string, AnyComponent>>(
  parts: CheckedParts<Parts>,
): Parts;
export function defineCompound<
  const Parts extends Record<string, AnyComponent>,
  const Primitives extends Record<string, AnyComponent>,
>(parts: CheckedParts<Parts>, primitives: Primitives): Parts & Primitives;
export function defineCompound(
  parts: Record<string, AnyComponent>,
  primitives?: Record<string, AnyComponent>,
) {
  return { ...parts, ...primitives };
}

/**
 * 同じものの変種（TrackArt.Decorative と TrackArt.Labeled など）をまとめて名前空間にする。
 * 共有する状態がないので context は使わない。boolean の props を受け取る変種は型エラーになる。
 */
export function defineVariants<const Variants extends Record<string, AnyComponent>>(
  variants: Variants & { [Name in keyof Variants]: CheckVariant<Name & string, Variants[Name]> },
): Variants {
  return variants;
}
