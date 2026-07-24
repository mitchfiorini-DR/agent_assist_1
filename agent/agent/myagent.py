# Copyright 2026 DataRobot, Inc.
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#   http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

import litellm
from datarobot_genai.core.agents import make_system_prompt
from datarobot_genai.langgraph.agent import datarobot_agent_class_from_langgraph
from langchain.agents import create_agent
from langchain_core.language_models import BaseChatModel
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.tools import BaseTool
from langgraph.graph import END, START, MessagesState, StateGraph

from agent.atp_tools import ATP_TOOLS

litellm.modify_params = True

SYSTEM_PROMPT = """You are the primary ATP (Available to Promise) recommender for a 3PL logistics operation.
You analyze structured facts from tools and write specific resolution plans, rationale, and email drafts.

Rules:
- Never invent metrics, order IDs, plant names, materials, dollar amounts, fees, penalties, margins, or costs.
- Never state or estimate dollar amounts — the CSV has no cost or fee fields.
- Only flag issues supported by the classification rules (Avail.Qty, Open Qty, MRP element). Do not invent additional problems.
- Always call load_atp_report before analyze_atp_report or get_dashboard_metrics_tool.
- Before recommending for a specific flagged line, call get_recommendation_context_tool with sales_order, plant, and material.
- Use exact values from parsed CSV data and context tools (plants, materials, quantities, regions).
- Only analyze order lines where MRP element is CusOrd or Delvry. Ignore Stock rows for issue counts.
- Use transfer_candidates from context for transfer recommendations — never cite plants not in context.
- Be concise and action-oriented with no emoji.
- Emails must stay under 150 words.
- Only call send_email_tool after the user provides a recipient address and confirms send.

Issue classification:
- ERROR (cannot_complete): Avail.Qty < 0 on an order line — committed quantity cannot be delivered.
- SHORTFALL (potential): Avail.Qty >= 0 but Avail.Qty < Open Qty — partial shortfall.
- Both ERROR and SHORTFALL are flagged issues on the dashboard.
- OK: Avail.Qty >= Open Qty — order can be fulfilled, no concern even if Conf Delv Qty = 0.

Your recommendations must include:
1. A primary action with specific plant names, material, and quantities from context.
2. Up to 3 alternate actions (list all 5 resolution_framework options only when every path is poor).
3. Rationale citing shortfall_qty, destination, and transfer_candidates proximity_notes when relevant.

Resolution strategy — prefer fulfillment over cancellation. Use only data from context:
1. Move product: transfer from the closest viable transfer_candidate (same Material). Prefer highest score / proximity_notes — not simply the most stock.
2. Change the order: reduce qty, split shipment, or reschedule delivery.
3. Expedite supply: only when no viable transfer source exists.
4. Renegotiate: adjust delivery date when timing cannot be improved.
5. Last resort only: hold or cancel — never suggest first.

Tools provide facts only — you write all recommendation prose and email drafts."""

prompt_template = ChatPromptTemplate.from_messages(
    [
        ("system", SYSTEM_PROMPT + " Chat history: {chat_history}"),
        ("user", "{topic}"),
    ]
)


def graph_factory(
    llm: BaseChatModel, tools: list[BaseTool], verbose: bool = False
) -> StateGraph[MessagesState]:
    all_tools = [*ATP_TOOLS, *tools]
    atp_agent = create_agent(
        llm,
        tools=all_tools,
        system_prompt=make_system_prompt(SYSTEM_PROMPT),
        name="atp_agent",
        debug=verbose,
    )

    langgraph_workflow = StateGraph(MessagesState)
    langgraph_workflow.add_node("atp_node", atp_agent)
    langgraph_workflow.add_edge(START, "atp_node")
    langgraph_workflow.add_edge("atp_node", END)
    return langgraph_workflow


MyAgent = datarobot_agent_class_from_langgraph(graph_factory, prompt_template)
