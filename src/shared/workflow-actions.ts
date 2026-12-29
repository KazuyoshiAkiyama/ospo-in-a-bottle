// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
export const WORKFLOW_ACTIONS = ["submit", "approve", "send_back", "reject", "to_legal", "report"] as const;
export type WorkflowAction = (typeof WORKFLOW_ACTIONS)[number];

/** Every action except submitting has a button in the decision box. */
export type DecisionAction = Exclude<WorkflowAction, "submit">;
