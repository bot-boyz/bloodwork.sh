import { defineRule, eslintCompatPlugin } from "@oxlint/plugins"
import type { ESTree } from "@oxlint/plugins"

// Directives that only work as comments: lint and type escapes, the SAFETY reason a type assertion needs, and bundler
// annotations.
const DIRECTIVE = /^\s*(oxlint-|eslint-|@ts-|SAFETY:|@vite-ignore|[#@]__PURE__|@__NO_SIDE_EFFECTS__)/

type Fn = ESTree.Function | ESTree.ArrowFunctionExpression

const noCommentsInFunctions = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Comments explain a module or a declaration, never the statements inside a function." },
    messages: {
      inside:
        "No comments inside functions: name the step (a function or a variable), or say it in the comment above the declaration."
    }
  },
  create(context) {
    const bodies: Array<readonly [number, number]> = []

    const body = (node: Fn) => {
      if (node.body) bodies.push([node.body.start, node.body.end])
    }

    return {
      FunctionDeclaration: body,
      FunctionExpression: body,
      ArrowFunctionExpression: body,
      "Program:exit"() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (DIRECTIVE.test(comment.value)) continue

          if (bodies.some(([start, end]) => comment.start > start && comment.end < end))
            context.report({ loc: comment.loc, messageId: "inside" })
        }
      }
    }
  }
})

export default eslintCompatPlugin({
  meta: { name: "bloodwork" },
  rules: { "no-comments-in-functions": noCommentsInFunctions }
})
