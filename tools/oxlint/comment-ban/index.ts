import { eslintCompatPlugin } from "@oxlint/plugins";

import { noCommentsRule } from "./rule.ts";

const commentBanPlugin = eslintCompatPlugin({
  meta: { name: "comment-ban" },
  rules: { "no-comments": noCommentsRule },
});

export default commentBanPlugin;
