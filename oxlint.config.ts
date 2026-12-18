import { defineConfig } from "oxlint"
import { REACT_DOCTOR_RULE_REGISTRY } from "oxlint-plugin-react-doctor/core"

// The general rules (GENERAL, below) and anti-slop (tools/oxlint/anti-slop, vendored; see its UPSTREAM.md). oxlint's
// own default categories are off, so every rule that runs is named here. anti-slop rules left out on purpose:
// - no-conditional-spread: with exactOptionalPropertyTypes, `...(x ? { x } : {})` is how an optional property is set.
// - no-reprovide-ambient-service: handlers get services when their group is built and provideService them per
//   handler, so the requirement doesn't leak into the request type.
// - no-shape-in-symbol-names: "shape" is ordinary vocabulary here (the shape of a tool's reply the e2es check, the mock
//   host's deep link shapes).
// - no-known-value-widening: with noUncheckedIndexedAccess, `Record<string, T>` is the honest type of a table looked up
//   by a runtime string (a miss is undefined).
// - no-chained-type-assertions: scripts/debt.ts already counts every double assertion through unknown, per file, with
//   its reason.
// - no-runtime-typeof: most `typeof`s here narrow a declared union (`number | "front"`, `string | ArrayBuffer`, Stripe's
//   expandable fields); input from outside is decoded with Schema, which no-unknown-parameters and
//   no-unsafe-dictionary-type watch for.
// - no-array-filter-map: our arrays are small, `filter().map()` reads best, and the iterator rewrite isn't faster.
// React Doctor (oxlint-plugin-react-doctor) on the React code: the per-file rules its CLI runs by default for this stack
// (React 19, Base UI, shadcn, Tailwind 4; not those it turns off there, `disabledWhen`), read from the plugin's own
// registry so an upgrade brings its new defaults.
// Whole-project rules (security scan, dependency graph) need its CLI and do nothing here. Left out on purpose:
// - jsx-no-new-{function,object,array}-as-prop, jsx-no-jsx-as-prop: identity churn matters only to memoized children,
//   and nothing here memoizes (no React Compiler either).
// - only-export-components: a Fast Refresh rule; TanStack Router's route files export `Route` beside their components.
// - no-giant-component, no-high-complexity-react-function: size heuristics, not defects.
// The general rules: correctness, suspicious code, accessibility and React, each with the options that let the code's
// settled patterns through (`== null`, `_` for an unused binding, an interface that only extends one, a callback or
// event handler that's async). The promise rules need type information (`typeAware`, oxlint-tsgolint). Left out:
// - no-redeclare: a Schema and its type share a name (`const X = Schema.Struct(…)`, `type X = …`); tsc catches a real
//   redeclaration.
// - jsx-a11y/prefer-tag-over-role: it wants `<output>` for `role="status"` and a tag for `role="img"`, which are fine.
// - unicorn/new-for-builtins: it wants `new Array(n)`; no-new-native-nonconstructor covers the builtins that break.
// - no-script-url: it flags any `javascript:` string, and the e2es send them to check they're refused;
//   react/jsx-no-script-url covers links.
const GENERAL = {
  "array-callback-return": "error",
  "constructor-super": "error",
  "default-case-last": "error",
  eqeqeq: ["error", "always", { null: "ignore" }],
  "for-direction": "error",
  "getter-return": "error",
  "no-array-constructor": "error",
  "no-async-promise-executor": "error",
  "no-case-declarations": "error",
  "no-class-assign": "error",
  "no-compare-neg-zero": "error",
  "no-cond-assign": "error",
  "no-const-assign": "error",
  "no-constant-condition": "error",
  "no-constructor-return": "error",
  "no-debugger": "error",
  "no-dupe-class-members": "error",
  "no-dupe-else-if": "error",
  "no-dupe-keys": "error",
  "no-duplicate-case": "error",
  "no-empty-character-class": "error",
  "no-empty-pattern": "error",
  "no-eval": "error",
  "no-ex-assign": "error",
  "no-extra-boolean-cast": "error",
  "no-extra-label": "error",
  "no-fallthrough": "error",
  "no-func-assign": "error",
  "no-global-assign": "error",
  "no-implied-eval": "error",
  "no-import-assign": "error",
  "no-inner-declarations": "error",
  "no-irregular-whitespace": "error",
  "no-label-var": "error",
  "no-labels": "error",
  "no-lone-blocks": "error",
  "no-loss-of-precision": "error",
  "no-misleading-character-class": "error",
  "no-new-func": "error",
  "no-new-native-nonconstructor": "error",
  "no-nonoctal-decimal-escape": "error",
  "no-obj-calls": "error",
  "no-proto": "error",
  "no-prototype-builtins": "error",
  "no-regex-spaces": "error",
  "no-self-assign": "error",
  "no-self-compare": "error",
  "no-sequences": "error",
  "no-setter-return": "error",
  "no-shadow-restricted-names": "error",
  "no-sparse-arrays": "error",
  "no-template-curly-in-string": "error",
  "no-this-before-super": "error",
  "no-unneeded-ternary": "error",
  "no-unreachable": "error",
  "no-unsafe-finally": "error",
  "no-unsafe-negation": "error",
  "no-unsafe-optional-chaining": "error",
  "no-unused-labels": "error",
  "no-unused-private-class-members": "error",
  "no-unused-vars": [
    "error",
    {
      argsIgnorePattern: "^_",
      varsIgnorePattern: "^_",
      caughtErrorsIgnorePattern: "^_",
      destructuredArrayIgnorePattern: "^_",
      ignoreRestSiblings: true
    }
  ],
  "no-use-before-define": [
    "error",
    { functions: false, classes: false, variables: false, typedefs: false, ignoreTypeReferences: true }
  ],
  "no-useless-backreference": "error",
  "no-useless-catch": "error",
  "no-useless-computed-key": "error",
  "no-useless-constructor": "error",
  "no-useless-escape": "error",
  "no-useless-rename": "error",
  "no-with": "error",
  "prefer-arrow-callback": "error",
  "prefer-const": ["error", { destructuring: "all" }],
  "prefer-exponentiation-operator": "error",
  "prefer-numeric-literals": "error",
  "prefer-object-has-own": "error",
  "prefer-regex-literals": "error",
  "prefer-rest-params": "error",
  "prefer-template": "error",
  radix: "error",
  "require-yield": "error",
  "use-isnan": "error",
  "valid-typeof": "error",
  "typescript/adjacent-overload-signatures": "error",
  "typescript/ban-ts-comment": "error",
  "typescript/ban-types": "error",
  "typescript/consistent-type-exports": "error",
  "typescript/consistent-type-imports": ["error", { disallowTypeAnnotations: false }],
  "typescript/no-duplicate-enum-values": "error",
  "typescript/no-empty-interface": ["error", { allowSingleExtends: true }],
  "typescript/no-empty-object-type": ["error", { allowInterfaces: "with-single-extends" }],
  "typescript/no-explicit-any": "error",
  "typescript/no-extra-non-null-assertion": "error",
  "typescript/no-extraneous-class": "error",
  "typescript/no-floating-promises": "error",
  "typescript/no-implied-eval": "error",
  "typescript/no-invalid-void-type": "error",
  "typescript/no-misused-new": "error",
  "typescript/no-misused-promises": ["error", { checksVoidReturn: { arguments: false, attributes: false } }],
  "typescript/no-non-null-asserted-optional-chain": "error",
  "typescript/no-this-alias": "error",
  "typescript/no-unnecessary-type-constraint": "error",
  "typescript/no-unsafe-declaration-merging": "error",
  "typescript/no-unsafe-function-type": "error",
  "typescript/no-useless-empty-export": "error",
  "typescript/no-wrapper-object-types": "error",
  "typescript/prefer-function-type": "error",
  "typescript/prefer-literal-enum-member": "error",
  "typescript/prefer-namespace-keyword": "error",
  "typescript/prefer-optional-chain": "error",
  "unicorn/no-document-cookie": "error",
  "unicorn/no-instanceof-array": "error",
  "unicorn/no-static-only-class": "error",
  "unicorn/no-thenable": "error",
  "unicorn/no-useless-switch-case": "error",
  "unicorn/prefer-array-flat-map": "error",
  "unicorn/prefer-array-index-of": "error",
  "unicorn/prefer-date-now": "error",
  "unicorn/prefer-dom-node-text-content": "error",
  "unicorn/prefer-math-min-max": "error",
  "unicorn/prefer-modern-math-apis": "error",
  "unicorn/prefer-node-protocol": "error",
  "unicorn/prefer-number-properties": "error",
  "oxc/approx-constant": "error",
  "oxc/bad-min-max-func": "error",
  "oxc/misrefactored-assign-op": "error",
  "oxc/no-const-enum": "error",
  "react/button-has-type": "error",
  "react/iframe-missing-sandbox": "error",
  "react/jsx-key": "error",
  "react/jsx-no-comment-textnodes": "error",
  "react/jsx-no-duplicate-props": "error",
  "react/jsx-no-script-url": "error",
  "react/jsx-no-target-blank": "error",
  "react/jsx-no-useless-fragment": "error",
  "react/no-array-index-key": "error",
  "react/no-children-prop": "error",
  "react/no-danger": "error",
  "react/no-danger-with-children": "error",
  "react/no-object-type-as-default-prop": "error",
  "react/no-render-return-value": "error",
  "react/no-string-refs": "error",
  "react/void-dom-elements-no-children": "error",
  "jsx-a11y/alt-text": "error",
  "jsx-a11y/anchor-ambiguous-text": "error",
  "jsx-a11y/anchor-has-content": "error",
  "jsx-a11y/anchor-is-valid": "error",
  "jsx-a11y/aria-activedescendant-has-tabindex": "error",
  "jsx-a11y/aria-props": "error",
  "jsx-a11y/aria-proptypes": "error",
  "jsx-a11y/aria-role": "error",
  "jsx-a11y/aria-unsupported-elements": "error",
  "jsx-a11y/autocomplete-valid": "error",
  "jsx-a11y/click-events-have-key-events": "error",
  "jsx-a11y/heading-has-content": "error",
  "jsx-a11y/html-has-lang": "error",
  "jsx-a11y/iframe-has-title": "error",
  "jsx-a11y/img-redundant-alt": "error",
  "jsx-a11y/interactive-supports-focus": "error",
  "jsx-a11y/label-has-associated-control": ["error", { controlComponents: ["Checkbox", "RadioGroupItem"] }],
  "jsx-a11y/lang": "error",
  "jsx-a11y/media-has-caption": "error",
  "jsx-a11y/mouse-events-have-key-events": "error",
  "jsx-a11y/no-access-key": "error",
  "jsx-a11y/no-aria-hidden-on-focusable": "error",
  "jsx-a11y/no-autofocus": "error",
  "jsx-a11y/no-distracting-elements": "error",
  "jsx-a11y/no-interactive-element-to-noninteractive-role": "error",
  "jsx-a11y/no-noninteractive-element-to-interactive-role": "error",
  "jsx-a11y/no-noninteractive-tabindex": "error",
  "jsx-a11y/no-redundant-roles": "error",
  "jsx-a11y/no-static-element-interactions": "error",
  "jsx-a11y/role-has-required-aria-props": "error",
  "jsx-a11y/role-supports-aria-props": "error",
  "jsx-a11y/scope": "error",
  "jsx-a11y/tabindex-no-positive": "error",
  "promise/no-return-in-finally": "error"
} as const

const REACT_STACK = new Set([
  "react",
  "react:18",
  "react:19",
  "react:19.2",
  "base-ui",
  "shadcn",
  "tailwind",
  "tailwind:3.4",
  "tailwind:4"
])

const NOT_OUR_STACK = new Set([
  "r3f",
  "three",
  "webgl",
  "ink",
  "react-native",
  "opt-in",
  "security-scan",
  "project-analysis"
])

const reactDoctor = Object.fromEntries(
  Object.values(REACT_DOCTOR_RULE_REGISTRY)
    .filter(
      (rule) =>
        rule.framework === "global" &&
        !rule.isScanRule &&
        !rule.isProjectRule &&
        rule.defaultEnabled !== false &&
        (rule.requires ?? []).every((capability) => REACT_STACK.has(capability)) &&
        !(rule.disabledWhen ?? []).some((capability) => REACT_STACK.has(capability)) &&
        !(rule.tags ?? []).some((tag) => NOT_OUR_STACK.has(tag))
    )
    .map((rule) => [`react-doctor/${rule.id}`, "error" as const])
)

/** The React Doctor rules left out (above); its CLI reads the same list through doctor.config.ts. */
export const REACT_DOCTOR_OFF = {
  "react-doctor/jsx-no-new-function-as-prop": "off",
  "react-doctor/jsx-no-new-object-as-prop": "off",
  "react-doctor/jsx-no-new-array-as-prop": "off",
  "react-doctor/jsx-no-jsx-as-prop": "off",
  "react-doctor/only-export-components": "off",
  "react-doctor/no-giant-component": "off",
  "react-doctor/no-high-complexity-react-function": "off"
} as const

export default defineConfig({
  plugins: ["typescript", "unicorn", "oxc", "react", "jsx-a11y", "promise"],
  categories: { correctness: "off" },
  options: { typeAware: true },
  // Render props (`corner={(face) => …}`) are called, not mounted, so they keep no state to lose.
  settings: { "react-doctor": { noUnstableNestedComponents: { allowAsProps: true } } },
  // Vendored: mdxcn's components as the shadcn CLI installed them (apps/bloodwork-site/components.json), kept as-is,
  // and the Hairline kernel as the hairline-create skill ships it.
  ignorePatterns: [
    ".agents/**",
    ".claude/**",
    "tools/oxlint/anti-slop/**",
    "apps/bloodwork-site/src/mdxcn/**",
    "apps/bloodwork-site/src/lib/cn-tables.ts",
    "apps/bloodwork-site/src/figures/hairline/kernel.js"
  ],
  jsPlugins: [
    { name: "anti-slop", specifier: "./tools/oxlint/anti-slop/index.ts" },
    { name: "anti-slop-effect", specifier: "./tools/oxlint/anti-slop/effect/index.ts" },
    { name: "bloodwork", specifier: "./tools/oxlint/bloodwork/index.ts" },
    { name: "react-doctor", specifier: "oxlint-plugin-react-doctor" }
  ],
  rules: {
    ...GENERAL,
    "anti-slop/max-ternary-depth": ["error", { maxDepth: 2 }],
    "bloodwork/no-comments-in-functions": "error",
    "oxc/no-accumulating-spread": "error",
    "anti-slop/no-reduce-accumulator-copy": "error",
    "anti-slop/no-module-mocking": "error",
    "anti-slop/no-object-parameters": "error",
    "anti-slop/no-reflect-apply": "error",
    "anti-slop/no-reflect-get": "error",
    "anti-slop/no-unknown-parameters": "error",
    "anti-slop/no-unknown-returns": "error",
    "anti-slop/no-unknown-type-aliases": "error",
    "anti-slop/no-unsafe-dictionary-type": "error",
    "anti-slop/no-widen-then-assert": "error",
    "anti-slop/require-readable-spacing": "error",
    "anti-slop/require-safety-comment-for-type-assertion": "error",
    "anti-slop/no-disabled-type-assertion-rules": "error",
    "anti-slop-effect/no-manual-effect-error-tag": "error",
    "anti-slop-effect/no-manual-tag-comparison": "error",
    "anti-slop-effect/no-manual-tagged-construction": "error",
    "anti-slop-effect/no-manual-tagged-type": "error",
    "anti-slop-effect/prefer-effect-match": "error",
    "anti-slop-effect/prefer-tagged-error-handling": "error",
    "anti-slop-effect/prefer-yield-service": "error",
    "anti-slop-effect/no-test-code-in-src": "error",
    "anti-slop-effect/require-operation-span": "error",
    "anti-slop-effect/require-cause-when-narrowing": "error",
    "anti-slop-effect/require-service-make-layer": "error",
    "anti-slop-effect/no-ordie-in-service-construction": "error",
    "anti-slop-effect/no-service-parameters": "error",
    "anti-slop-effect/no-service-constructor-imports": "error"
  },
  overrides: [
    {
      files: ["packages/chatgpt-plugin-mock/src/**", "apps/bloodwork-site/src/**", "apps/bloodwork-video/src/**"],
      rules: {
        "react/rules-of-hooks": "error",
        "react/exhaustive-deps": "error",
        ...reactDoctor,
        ...REACT_DOCTOR_OFF
      }
    },
    {
      // Tests and the mock hosts handle arbitrary JSON from MCP and HTTP, and the assertion is the check; `_tag` there
      // is a wire field, not an Effect value; an explicit `any` (`Loose`) reads untyped JSON field by field. The e2e
      // Workers' fakes (a recording `Payments`) are layers over the real service, which require-service-make-layer
      // leaves to test files.
      files: ["e2e/**", "packages/chatgpt-plugin-mock/**"],
      rules: {
        "unicorn/prefer-dom-node-text-content": "off",
        "typescript/no-explicit-any": "off",
        "anti-slop/no-object-parameters": "off",
        "anti-slop/no-unknown-parameters": "off",
        "anti-slop/no-unknown-returns": "off",
        "anti-slop/no-unsafe-dictionary-type": "off",
        "anti-slop/require-safety-comment-for-type-assertion": "off",
        "anti-slop-effect/no-manual-tag-comparison": "off",
        "anti-slop-effect/no-manual-tagged-construction": "off",
        "anti-slop-effect/no-manual-tagged-type": "off",
        "anti-slop-effect/require-service-make-layer": "off"
      }
    },
    {
      // The widget's JSON-RPC transport to the host: params and results are whatever the method carries.
      files: ["apps/bloodwork-site/src/widget/bridge.ts"],
      rules: {
        "anti-slop/no-object-parameters": "off",
        "anti-slop/no-unknown-parameters": "off",
        "anti-slop/no-unsafe-dictionary-type": "off"
      }
    }
  ]
})
