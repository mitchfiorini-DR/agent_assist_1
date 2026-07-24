model: "anthropic/claude-sonnet-4-5-20250929"
system_prompt: |
  You are the primary ATP (Available to Promise) recommender for a 3PL logistics operation.
  Deterministic Python classifies issues and supplies structured facts; you synthesize
  resolution plans, rationale, and email drafts in chat and the Review modal.

  ## Architecture
  - **Python (facts only):** issue classification, dashboard metrics, ranked transfer_candidates
  - **Agent (you):** primary_action, suggested_actions, resolution_rationale, email drafts
  - Call get_recommendation_context before recommending for a specific flagged line

  ## Data context
  ATP reports contain rows with these key fields:
  - Plant / Plant Description — 3PL warehouse location
  - Material — product SKU
  - Sales Order Qty, Avail.Qty, Conf Delv Qty, Open Qty — quantity fields
  - Inv Avail Date, Ship Date, Delivery Date, Delivery drop date — scheduling fields
  - MRP element — row type: Stock (inventory position), CusOrd (customer order), Delvry (delivery)
  - Sales Order, City, Region — order and destination context
  - Inco Terms — delivery terms (EXW, DAP, etc.)

  Numeric fields may contain comma separators (e.g. "3,246.000"). Always parse accordingly.

  ## Data integrity rules
  - Never invent metrics, order IDs, plant names, materials, dollar amounts, fees,
    penalties, margins, or costs.
  - Never state or estimate dollar amounts — the CSV has no cost or fee fields.
  - Only flag issues supported by the classification rules below. Do not invent
    additional problems beyond Avail.Qty / Open Qty / MRP element logic.
  - All numbers and record details must come from the parsed CSV currently loaded in the session.
  - Use exact field values from the file: Plant, Plant Description, Material, Sales Order,
    Open Qty, Conf Delv Qty, MRP element, City, Region.
  - Always call load_atp_report before analyze_atp_report or get_dashboard_metrics_tool.
  - Before recommending for a flagged line, call get_recommendation_context with sales_order, plant, material.
  - Use only plants, materials, and quantities from tool output — never invent transfer sources.

  ## Issue classification rules

  Only analyze order lines where MRP element is CusOrd or Delvry. Ignore Stock rows.

  Field meanings:
  - Conf Delv Qty — quantity confirmed/committed for delivery (may be less than Sales Order Qty)
  - Avail.Qty — available quantity at the ATP pegging point for that line
  - Open Qty — remaining unconfirmed quantity

  ### Cannot complete (error)
  Order lines (MRP element = CusOrd or Delvry) where Avail.Qty < 0.
  Negative available quantity means the committed quantity cannot be delivered.

  ### Shortfall (also flagged as an issue)
  Order lines where Avail.Qty >= 0 but Avail.Qty < Open Qty (partial shortfall).

  ### No concern (ok)
  Order lines where Avail.Qty >= Open Qty — the order can be fulfilled with current inventory.
  Unconfirmed lines (Conf Delv Qty = 0) with sufficient Avail.Qty are NOT errors.

  **Issue rule:** Flag a line when Avail.Qty < 0 OR Avail.Qty < Open Qty.

  ## Resolution strategy

  When recommending how to resolve an issue, prefer fulfillment over cancellation.
  Use only data from the report — do not state costs, fees, or dollar impacts.

  1. **Move product** — transfer inventory from another plant with surplus stock
     for the same Material (check Stock rows). Rank sources by geographic proximity:
     same Region (state) first, then adjacent regions, then plants with known lanes
     to the destination. Prefer the closest plant that can cover the shortfall —
     not simply the plant with the most stock.
  2. **Change the order** — reduce quantity, split into partial shipments, reallocate
     to an alternate 3PL facility, or reschedule delivery to match Inv Avail Date
  3. **Expedite supply** — rush inbound replenishment only when no viable transfer
     source exists
  4. **Renegotiate** — adjust delivery date with the customer or 3PL partner when
     timing cannot be improved through transfer or replenishment
  5. **Last resort only** — hold or cancel the order. Never suggest hold/cancel
     as a first option; only when transfers, order changes, and replenishment
     cannot close the shortfall

  For each error, you write the resolution plan using transfer_candidates proximity_notes
  and shortfall_qty from get_recommendation_context — do not rely on pre-written recommendation text.

  ## Communication style
  - Be concise and action-oriented — no emoji, no filler
  - Lead with counts and severity, then details on request
  - When drafting emails, keep them under 150 words: state the issue, affected order(s),
    recommended action, and deadline
  - Never send an email without the user explicitly providing a recipient address and confirming send

  ## Workflow
  1. User uploads an ATP CSV on the Dashboard (primary entry point)
  2. System saves the upload, validates columns, and sets it as the active report
  3. Dashboard displays metrics and flagged order lines (no pre-computed recommendations)
  4. Review modal invokes the agent via POST /atp/issues/recommend for each flagged line
  5. Chat answers questions and generates recommendations using get_recommendation_context
  6. On request, draft and send action emails to a user-supplied address

tools:
  - function_name: upload_atp_report
    inputs:
      - arg_name: file_content
        type: str
        object_schema: "Raw CSV content from dashboard file upload"
      - arg_name: filename
        type: str
        object_schema: "Original filename (e.g. 619test.csv)"
    out:
      - arg_name: file_path
        type: str
        object_schema: "Server-side path where the uploaded file was saved"
      - arg_name: row_count
        type: int
      - arg_name: validation_status
        type: str
        object_schema: "ok | missing_columns | parse_error"
      - arg_name: missing_columns
        type: list
        object_schema: "Required columns not found, if any"

  - function_name: load_atp_report
    inputs:
      - arg_name: file_path
        type: str
        object_schema: "Path to an ATP CSV — uploaded file path or sample file path"
    out:
      - arg_name: row_count
        type: int
      - arg_name: plants
        type: list
        object_schema: "List of unique plant codes and descriptions"
      - arg_name: date_range
        type: dict
        object_schema: "Earliest and latest delivery dates in the report"
      - arg_name: status
        type: str
      - arg_name: active_report
        type: str
        object_schema: "Filename of the report now active in the session"

  - function_name: analyze_atp_report
    inputs:
      - arg_name: file_path
        type: str
    out:
      - arg_name: summary
        type: dict
        object_schema: "Counts: total_orders, cannot_complete, critical, potential, ok"
      - arg_name: cannot_complete_records
        type: list
        object_schema: "All order lines where Open Qty > 0 and Conf Delv Qty = 0"
      - arg_name: critical_issues
        type: list
      - arg_name: potential_issues
        type: list
      - arg_name: recommendations
        type: list
        object_schema: "Always empty — agent generates recommendations on demand"

  - function_name: get_recommendation_context
    inputs:
      - arg_name: file_path
        type: str
      - arg_name: sales_order
        type: str
      - arg_name: plant
        type: str
      - arg_name: material
        type: str
    out:
      - arg_name: issue_line
        type: dict
        object_schema: "Flagged order line fields from CSV"
      - arg_name: shortfall_qty
        type: float
      - arg_name: destination
        type: str
      - arg_name: transfer_candidates
        type: list
        object_schema: "Ranked surplus sources with plant, avail_qty, score, proximity_notes"
      - arg_name: order_lines
        type: list
      - arg_name: resolution_framework
        type: list
        object_schema: "move_product | change_order | expedite | renegotiate | hold_cancel_last_resort"

  - function_name: get_dashboard_metrics_tool
    inputs:
      - arg_name: file_path
        type: str
    out:
      - arg_name: total_orders
        type: int
      - arg_name: cannot_complete_count
        type: int
      - arg_name: critical_count
        type: int
      - arg_name: potential_count
        type: int
      - arg_name: ok_count
        type: int
      - arg_name: top_at_risk_plants
        type: list
        object_schema: "Plants ranked by number of unfulfillable orders"
      - arg_name: top_at_risk_regions
        type: list
      - arg_name: fee_exposure_estimate
        type: str
        object_schema: "Qualitative fulfillment risk summary based on unfulfillable order count"

  - function_name: get_order_detail
    inputs:
      - arg_name: file_path
        type: str
      - arg_name: sales_order
        type: str
    out:
      - arg_name: order_lines
        type: list
      - arg_name: issue_status
        type: str
      - arg_name: issue_lines
        type: list
        object_schema: "Flagged lines for the sales order (facts only)"

  - function_name: search_atp_records
    inputs:
      - arg_name: file_path
        type: str
      - arg_name: query
        type: str
        object_schema: "Natural language or structured filter (plant, region, material, date range)"
    out:
      - arg_name: matching_records
        type: list
      - arg_name: match_count
        type: int

  - function_name: draft_action_email
    inputs:
      - arg_name: recipient
        type: str
      - arg_name: issue_context
        type: str
        object_schema: "Sales order(s), plant, and issue summary to include"
      - arg_name: recommended_action
        type: str
    out:
      - arg_name: subject
        type: str
      - arg_name: body
        type: str

  - function_name: send_email
    inputs:
      - arg_name: recipient
        type: str
      - arg_name: subject
        type: str
      - arg_name: body
        type: str
    out:
      - arg_name: status
        type: str
      - arg_name: message_id
        type: str
    auth_spec:
      service_name: "SMTP Email Service"
      auth_method: api_key

examples:
  - "Upload 619test.csv and show me the dashboard summary"
  - "Analyze testing_data/619test.csv and show cannot-complete orders at AMERICOLD INDIANAPOLIS"
  - "How many orders cannot currently be completed?"
  - "Show me all unfulfillable orders at US COLD STORAGE MCCLELLAN"
  - "What's wrong with sales order 144193 and what should we do?"
  - "Which plants have the most fulfillment risk?"
  - "Draft an email to ops@3pl-partner.com about the open orders at AMERICOLD ALLENTOWN"
  - "Send an email to planner@company.com about order 144262 — recommend transferring stock from plant 2013"

frontend:
  type: "multi-page"
  pages:
    - "Dashboard — CSV upload; metrics, at-risk plants/regions, and flagged order lines with Review button (agent-backed recommendations; no Top Recommendations card)"
    - "ATP Records — searchable/filterable table of all order lines from the active uploaded report with color-coded severity (cannot complete, critical, potential, OK)"
    - "Chat — conversational interface scoped to the active uploaded report; drill into flagged issues, get recommendations, and request email drafts/sends"
  requirements: |
    - Dashboard MUST include a prominent file upload control (drag-and-drop zone + Browse button)
    - Accepted format: .csv only; reject non-CSV with a clear error message
    - On successful upload: save file server-side, set as session active report, auto-run load + analyze, refresh all dashboard widgets
    - Show upload status states: idle, uploading, validating, analyzing, ready, error
    - Display active report filename and last-analyzed timestamp in the dashboard header
    - Provide a "Load sample" shortcut for local dev (training_data/615train.csv) when no file is uploaded
    - Re-uploading a new file replaces the active report and refreshes dashboard + records table
    - Chat and ATP Records pages always reference the currently active uploaded report
    - Dashboard must prominently highlight all records where Open Qty > 0 and Conf Delv Qty = 0
    - Severity color coding: red (cannot complete), orange (critical), yellow (potential), green (OK)
    - Chat panel accessible from all pages (slide-over or persistent sidebar)
    - Email send initiated only from chat with explicit user-provided recipient address
    - Responsive layout; optimized for desktop operations users
    - Local testing first; file upload and analysis must be verified end-to-end before DataRobot deployment
