# Dynamic Workforce and Shared Equipment Optimisation Platform

## Project Knowledge Base and Technical Specification

> **Project title:** A Combined Approach to Staff Scheduling and Shared Equipment Management for Service Businesses  
> **Document purpose:** Consolidated, standalone project reference covering the problem domain, research rationale, proposed solution, requirements, architecture, algorithms, data strategy, evaluation, risks, and implementation boundaries.  
> **Source basis:** Consolidated from the supplied project notes, proposal document, and proposal presentation. Administrative and institution-specific material has been removed. Repeated material has been merged while retaining distinct technical details and proposed research directions.

---

# 1. Executive Summary

Service-oriented small and medium-sized enterprises (SMEs), including multi-brand service groups that share staff, vehicles, tools, machinery, or other operational assets, need to align workforce capacity and physical resources with changing customer demand.

Many smaller operators still prepare shifts using manual spreadsheets, paper records, and informal communication. Managers estimate demand from experience, schedule workers, and allocate equipment using separate records. This creates two recurring operational problems:

1. **Over-allocation during quiet periods:** Too many workers or too much equipment are assigned when demand is low. The result is unnecessary payroll expenditure, idle staff time, and underutilised assets.
2. **Under-allocation during busy periods:** Too few workers or insufficient equipment are available when demand increases. The result is service delays, missed service-level commitments, customer dissatisfaction, resource contention, and employee fatigue.

Existing software only partially addresses this problem. Enterprise workforce management (WFM) and enterprise resource planning (ERP) systems can provide extensive scheduling and administrative capabilities, but often depend on costly integrations and infrastructure. Lightweight SME HR and scheduling portals support administration but commonly rely on static schedules and manual demand estimates. Mathematical optimisation solvers can formalise scheduling constraints, but labour-only models may ignore shared equipment, worker rest, preferences, and practical operating conditions.

The proposed platform combines three core capabilities:

- **POS-free data ingestion:** Import historical orders, worker availability, wage information, skills, and shared asset inventories through standardised CSV or spreadsheet templates.
- **Predictive demand forecasting:** Forecast hourly service demand using historical order volume and relevant external covariates, including weather and day-of-week/calendar trends.
- **Joint staff-and-equipment optimisation:** Use a Genetic Algorithm (GA) to allocate cross-trained workers and shared equipment together, subject to demand, payroll, shift-duration, rest-period, availability, skill, and inventory constraints.

The platform is intended to operate as a transparent decision-support system. It generates roster options and explains relevant constraints and trade-offs, while a manager retains the authority to inspect, edit, and approve the final schedule. It is not intended to autonomously publish schedules or replace operational management.

The proposed evaluation compares the integrated approach against manual spreadsheet scheduling, a four-week historical moving-average forecast, and an isolated labour-only scheduling heuristic. Evaluation dimensions include data-ingestion performance, forecast accuracy, SLA fulfilment, payroll budget variance, asset utilisation, legal constraint violations, schedule fairness, model calibration, robustness, and execution time.

---

# 2. Project Vision and Objectives

## 2.1 Vision

Provide resource-constrained service businesses with an affordable, practical, and explainable way to plan hourly workforce shifts and shared equipment allocations together, using operational spreadsheets rather than requiring a costly POS or ERP integration.

## 2.2 Primary Goal

Design, develop, and evaluate a POS-free predictive demand forecasting and Genetic Algorithm joint-resource optimisation platform that co-allocates hourly workforce shifts and shared physical equipment under legal rest boundaries and master payroll budget caps.

## 2.3 Intended Outcomes

The project is expected to produce:

- A standardised CSV/XLSX ingestion and validation pipeline.
- A structured representation of historical orders, workers, skills, availability, wages, and equipment.
- An hourly demand forecasting engine using historical and external covariate data.
- Forecast uncertainty estimation and a mechanism for deferring high-risk decisions to a manager.
- A Genetic Algorithm solver that jointly allocates workers and physical assets.
- Constraint handling for budget, worker availability, skills, maximum shift duration, mandatory rest, and equipment inventory.
- A manager-facing dashboard for inspecting forecasts, rosters, resource utilisation, budget consumption, and service coverage.
- A human approval workflow for editing and approving proposed rosters.
- Reproducible benchmark scenarios and comparative evaluation results.
- An analysis of operational trade-offs, limitations, and appropriate deployment boundaries.

## 2.4 Core Design Principles

1. **POS-free by default:** Spreadsheet ingestion is the primary input route. Direct POS and ERP integration is outside the initial scope.
2. **Joint resource planning:** Staff and equipment are treated as connected resources rather than independent scheduling problems.
3. **Predictive rather than purely reactive:** Demand forecasts inform staffing and equipment requirements before shifts are generated.
4. **Human-centric scheduling:** Availability, rest, legal boundaries, skills, and fairness matter alongside cost and service coverage.
5. **Budget-aware operation:** The combined roster must respect the parent organisation's or business group's payroll budget cap.
6. **Explainability:** Managers should be able to understand demand drivers, resource conflicts, budget consumption, and why a roster may not fully cover demand.
7. **Human-in-the-loop governance:** Generated schedules are recommendations. Managers inspect, adjust, and approve them.
8. **Lightweight infrastructure:** The system should be practical for SMEs without specialist IT infrastructure or operations-research expertise.
9. **Measurable performance:** Design choices should be evaluated against explicit baselines and operational metrics.
10. **Reproducibility:** Data generation, preprocessing, experiments, model settings, and results should be traceable.

---

# 3. Problem Domain and Operating Context

## 3.1 Target Businesses

The platform is intended for service-oriented SMEs, including:

- Cleaning and maintenance businesses.
- Mobile and field-service operators.
- Delivery and logistics services.
- Retail and service operations.
- Repair and technical service providers.
- Multi-brand service groups operating from a shared resource hub.
- Businesses that pool employees, vehicles, tools, or machinery across service lines.

The system is particularly relevant when multiple brands or service lines use a shared pool of resources.

## 3.2 Typical Shared-Resource Environment

A parent business group may operate several brands. Each brand receives orders independently, but the brands share some or all of the following:

- Hourly employees.
- Cross-trained employees who can work across more than one service line.
- Vehicles and delivery fleets.
- Cleaning machinery.
- Specialist tools and equipment.
- A central equipment store or warehouse.
- A shared payroll budget.
- Supervisors or operational managers.

The platform must preserve the distinction between brand-level demand and group-level resource capacity.

For example, a sunny weekend may increase demand for an outdoor service brand while reducing demand for an indoor service. The forecasting engine should predict each brand's demand separately, then aggregate the demand that competes for shared staff and equipment.

## 3.3 Stakeholders

| Stakeholder | Main needs and responsibilities | Platform implications |
|---|---|---|
| SME owner | Control payroll, service quality, and resource use | Master budget settings, operational summaries, roster approval |
| Shift manager / supervisor | Prepare and manage feasible shifts | Spreadsheet upload, forecast inspection, roster editing and approval |
| Multi-brand operations manager | Coordinate pooled staff and equipment across brands | Consolidated demand and shared-resource views |
| Hourly employees | Have availability and rest respected; receive fair shift distribution | Availability profiles, legal constraints, fairness reporting |
| Customers | Receive reliable service within expected service levels | SLA coverage reporting and demand-capacity warnings |
| Business group / parent operator | Balance resources and budgets across brands | Group-level budget and shared inventory controls |

## 3.4 Current Operational Workflow

A typical manual workflow involves:

1. Managers collect order history from separate records or spreadsheets.
2. They estimate future workload using intuition and recent experience.
3. Managers create weekly or daily staff rosters.
4. Equipment, vehicles, and tools are assigned using separate logs.
5. Managers resolve clashes manually when multiple brands need the same resource.
6. Payroll and service coverage are reviewed after the schedule is prepared.
7. Adjustments are made through informal communication.

This workflow is fragmented because demand, staff, equipment, and budget information are not represented in one connected planning process.

## 3.5 Operational Failure Modes

### 3.5.1 Over-allocation

During quiet periods, the business may:

- Schedule more workers than required.
- Allocate equipment that remains unused.
- Pay staff for non-productive idle time.
- Keep vehicles or machinery reserved unnecessarily.
- Exceed efficient payroll targets.

### 3.5.2 Under-allocation

During demand peaks, the business may:

- Schedule too few workers.
- Assign workers without the required equipment.
- Allocate the same asset to more than one service line.
- Miss customer commitments or SLAs.
- Increase employee workload and fatigue.
- Experience service delays and customer dissatisfaction.

### 3.5.3 Cross-brand Resource Contention

When brands share a resource pool, each brand may create a locally reasonable roster that is globally infeasible. For example, two brands may each allocate the same vehicle or specialist machine during the same time interval.

The system therefore needs a consolidated resource view and group-level optimisation.

---

# 4. Problem Definition

## 4.1 Main Problem

Service-oriented SMEs and multi-brand service groups face the challenge of co-allocating hourly personnel and physical equipment under fluctuating customer demand, limited budgets, worker availability, legal rest requirements, and shared asset inventory constraints.

Existing systems address isolated parts of this workflow but do not consistently provide an affordable, POS-free, predictive, human-centric solution that jointly schedules staff and equipment.

## 4.2 Specific Problems

### A. Static administrative portals

Lightweight HR and scheduling portals can support attendance, leave, and administrative records. However, a static administrative view does not automatically forecast hourly demand or calculate the workforce and equipment needed to meet it.

### B. Enterprise integration barriers

Enterprise WFM and ERP systems may rely on POS APIs, central databases, extensive integrations, and specialist infrastructure. These requirements can be unaffordable or impractical for smaller service operators.

### C. Labour-only optimisation

Traditional personnel scheduling may optimise worker shifts without checking whether the vehicles, tools, or machinery needed to perform the work are available.

### D. Human constraints are insufficiently represented

A schedule that minimises wage cost may still be unsuitable if it creates excessive shifts, insufficient rest, unfair distributions of hours, or assignments that conflict with worker availability and skills.

### E. Fragmented multi-brand planning

Separate brand spreadsheets can create duplicate allocations, idle resources, and cross-brand scheduling conflicts.

## 4.3 Formal Problem Statement

Existing workforce management tools and operations research approaches do not adequately integrate POS-free covariate demand forecasting with joint human-labour and shared-equipment co-optimisation under legal rest and budget constraints for resource-constrained service enterprises.

---

# 5. Research and Solution Gaps

Four gaps motivate the proposed platform.

## 5.1 G1 — Infrastructure Barrier and POS/ERP Dependency

**Problem:** Enterprise scheduling platforms often assume continuous access to POS or ERP data. Smaller businesses may not have these systems, integrations, or technical resources.

**Why it matters:** A requirement for expensive integration can prevent SMEs from using predictive scheduling tools. Managers then continue to rely on fragmented spreadsheets.

**Proposed response:** Create a lightweight, standardised CSV/XLSX ingestion pipeline for order history, worker availability, wage information, skills, and shared asset inventories.

**Related research question:** RQ1.

## 5.2 G2 — Lack of Predictive Covariate Demand Modelling

**Problem:** Lightweight scheduling portals often rely on static weekly templates or manager intuition. They do not systematically incorporate local weather and calendar trends into hourly workload forecasts.

**Why it matters:** Managers may not anticipate demand spikes or quiet periods, resulting in overstaffing, understaffing, payroll waste, and service failures.

**Proposed response:** Build an external-covariate forecasting engine that combines historical service volume with local weather and day-of-week/calendar features to estimate hourly demand.

**Related research question:** RQ2.

## 5.3 G3 — Isolated Personnel Scheduling Without Shared-Asset Constraints

**Problem:** Personnel scheduling models may allocate workers without considering whether the required equipment, tools, or vehicles are available.

**Why it matters:** The resulting schedule can represent capacity that does not physically exist. Workers may be rostered without the resources required to perform their jobs.

**Proposed response:** Develop a joint resource allocation solver that allocates cross-trained staff and shared physical equipment together, ensuring that simultaneous assignments do not exceed inventory.

**Related research question:** RQ3.

## 5.4 G4 — Algorithmic Rigidity and Exclusion of Human-Centric Constraints

**Problem:** Cost-focused optimisation can produce schedules that ignore worker fatigue, legal rest requirements, availability, and fairness.

**Why it matters:** Infeasible or inequitable schedules can increase fatigue, dissatisfaction, and turnover.

**Proposed response:** Encode shift duration, mandatory rest, worker availability, skills, and schedule fairness into the optimisation process. Retain manager approval.

**Related research question:** RQ4.

## 5.5 Combined Research Gap

There is a need for a lightweight, POS-free, predictive scheduling engine that combines historical service volume, local weather, day-of-week trends, cross-trained staff availability, shared equipment capacity, and payroll limits to generate cost-capped and human-feasible rosters for single-brand and multi-brand service operations.

---

# 6. Proposed Solution

## 6.1 Solution Overview

The proposed platform is a combined staff scheduling and shared equipment management system for service businesses.

It operates through three core pillars:

1. Multi-brand POS-free data ingestion.
2. Multi-brand predictive demand aggregation.
3. Cross-brand joint cost-capped optimisation.

The wider conceptual architecture also includes uncertainty estimation, explainability, reporting, and a human-in-the-loop dashboard.

## 6.2 Pillar 1 — Multi-Brand POS-Free Data Ingestion

### How it works

The business uploads standardised CSV or spreadsheet templates rather than connecting directly to a POS system.

The input may include:

- Historical orders.
- Order timestamps.
- Brand or service-line identifiers.
- Service categories.
- Order quantities or workload measures.
- Estimated or recorded service durations.
- Worker profiles.
- Worker skills and cross-training.
- Worker availability.
- Wage rates or wage tiers.
- Shared equipment inventory.
- Equipment type and capacity.
- Equipment availability or maintenance status, where represented in the source data.

The ingestion layer validates and normalises the information into structured records and matrices for forecasting and optimisation.

### Multi-brand handling

Order records should retain a brand or service-line identifier. Shared staff and equipment should be represented in central resource datasets rather than duplicated independently under every brand.

This enables the platform to:

- Forecast each brand separately.
- Aggregate demand for shared resources.
- Identify simultaneous resource conflicts.
- Allocate pooled workers according to skills and availability.
- Apply a group-level payroll budget.

### Why spreadsheet-first ingestion matters

Smaller brands under a parent group may not have integrated ERP systems. Spreadsheet ingestion provides a lower-friction route to a common planning dataset without requiring enterprise infrastructure.

### Ingestion quality controls

The ingestion module should check:

- Required columns and headers.
- Valid date and time formats.
- Missing values.
- Invalid or negative quantities.
- Unknown brand, service, worker, or asset identifiers.
- Duplicate order records.
- Inconsistent service categories.
- Invalid worker availability intervals.
- Wage values and currency consistency.
- Asset counts and equipment identifiers.
- Invalid or implausible service durations.

The system should provide useful validation errors and identify records that need correction rather than silently accepting malformed inputs.

## 6.3 Pillar 2 — Multi-Brand Predictive Demand Aggregation

### How it works

The forecasting engine predicts hourly demand for each brand or service line separately.

Potential input features include:

- Historical order volume.
- Lagged demand.
- Rolling historical demand statistics.
- Hour of day.
- Day of week.
- Calendar and seasonal features.
- Local weather observations or forecasts.
- Weather-related rolling features.
- Brand and service category.

The model estimates hourly service workload and translates it into required labour hours and equipment capacity.

### Brand-level forecasting and group-level aggregation

The platform should preserve individual brand forecasts while also generating an aggregate resource-demand profile.

For a given hour:

- Brand A may require a certain number of labour hours and equipment units.
- Brand B may require a different number of labour hours and equipment units.
- Brand C may have its own demand profile.

The system then aggregates the requirements that compete for common staff and equipment pools.

### Example

A sunny weekend may increase demand for an outdoor cleaning service while reducing demand for an indoor service. A single static demand multiplier would not represent this difference well. Brand-specific forecasts allow the platform to model these demand patterns separately before consolidating shared-resource requirements.

### Forecast outputs

The forecast module should provide:

- Predicted hourly order volume by brand/service.
- Predicted hourly labour requirements.
- Predicted equipment requirements or capacity.
- Forecast intervals or uncertainty estimates.
- Error and calibration information from model evaluation.
- Warnings for high-uncertainty time windows.

## 6.4 Pillar 3 — Cross-Brand Joint Cost-Capped Solver

The optimisation engine receives predicted demand and allocates workers and equipment together.

### Staff allocation

The solver assigns cross-trained workers to service lines based on:

- Worker skills.
- Service requirements.
- Availability.
- Wage rates.
- Maximum shift duration.
- Mandatory rest periods.
- Existing assignments.
- Schedule fairness.
- Demand coverage.
- Payroll budget.

### Shared equipment allocation

The solver assigns vehicles, machinery, tools, or other assets to service work while ensuring that the total simultaneous allocation does not exceed the physical inventory.

For example, if the central inventory contains a limited number of a particular machine, the total number assigned across all brands at the same time must not exceed that count.

### Budget cap

The combined payroll cost across all brands must remain within the parent group's master payroll budget, subject to the configured objective and feasibility rules.

### Output

The solver produces proposed rosters containing:

- Worker assignment.
- Brand or service-line assignment.
- Shift start and end.
- Shift duration.
- Equipment or vehicle assignment.
- Expected service coverage.
- Estimated payroll cost.
- Budget utilisation or variance.
- Equipment utilisation.
- Constraint warnings.
- Fairness indicators.

---

# 7. Research Questions and Objectives

## 7.1 Main Research Question

How can a Point-of-Sale-free predictive demand forecasting and joint-resource optimisation framework co-allocate hourly workforce shifts and shared physical equipment under legal rest boundaries and master budget caps for small and medium service enterprises?

## 7.2 Sub-Research Questions

### RQ1 — Data Ingestion and Pipeline Efficiency

**Question:** How effectively can a standardised, POS-free CSV and spreadsheet data ingestion pipeline ingest and structure heterogeneous historical order records, worker availability profiles, and physical asset counts into actionable scheduling inputs without requiring enterprise POS hardware?

**Measures:**

- Data parsing accuracy (%).
- Ingestion error rate.
- Processing latency (seconds).
- Performance across varied spreadsheet templates.

**Experiment:** Test standardised baseline dataset templates and varied input formats.

### RQ2 — Predictive Demand Forecasting Accuracy

**Question:** To what extent does incorporating local weather forecasts and day-of-week calendar covariates into service demand forecasting reduce hourly labour and equipment demand prediction error compared with traditional static historical averaging baselines?

**Measures:**

- Mean Absolute Error (MAE).
- Root Mean Squared Error (RMSE).
- Mean Absolute Percentage Error (MAPE).

**Comparison:** External-covariate regression or time-series forecasting against a static four-week historical moving average.

### RQ3 — Joint Co-Optimisation Versus Isolated and Manual Baselines

**Question:** How does the proposed joint Genetic Algorithm solver compare with traditional manual spreadsheet baselines and isolated labour-only scheduling heuristics in terms of SLA coverage, shared asset utilisation efficiency, and master payroll budget variance?

**Measures:**

- SLA fulfilment rate (%).
- Shared asset utilisation efficiency (%).
- Master payroll budget variance (currency and %).

**Experiment:** Comparative ablation across low, medium, and high demand-volatility scenarios.

### RQ4 — Constraint Satisfaction and Schedule Fairness

**Question:** To what extent does enforcing statutory labour constraints, specifically maximum allowable shift durations and mandatory rest periods, affect schedule fairness and legal compliance without exceeding master payroll budget caps?

**Measures:**

- Legal rest violation count; target is zero.
- Schedule fairness using the Gini coefficient of shift distribution across workers.
- Total payroll budget-cap variance.
- Solver convergence and penalty-function effectiveness.

**Experiment:** Assess roster equity and constraint satisfaction across cross-trained worker pools.

## 7.3 Research Objectives

| ID | Objective | Expected deliverable |
|---|---|---|
| RO1 | Critically analyse WFM architectures, crew rostering models, and SME operational practices to identify limitations relating to POS dependencies, demand volatility, shared assets, and algorithmic rigidity. | Consolidated problem and literature analysis |
| RO2 | Define functional, non-functional, and data requirements and design a POS-free CSV/XLSX ingestion schema. | Requirements and ingestion design |
| RO3 | Build an external-covariate forecasting model using historical service volume, weather, and calendar trends. | Hourly demand forecasting engine |
| RO4 | Develop a Genetic Algorithm solver that jointly allocates cross-trained personnel and shared equipment under budget and labour constraints. | Joint optimisation engine |
| RO5 | Integrate ingestion, forecasting, and optimisation into a user-facing decision-support prototype. | Integrated manager-facing platform |
| RO6 | Evaluate the platform against manual and labour-only baselines using synthetic benchmark scenarios and multiple operational metrics. | Reproducible evaluation results |
| RO7 | Analyse operational trade-offs, decision boundaries, computational latency, and governance requirements. | Limitations and deployment guidance |

## 7.4 Gap-to-Question-to-Deliverable Mapping

| Gap | Research question | Core deliverable | Main evaluation |
|---|---|---|---|
| G1: POS/ERP infrastructure barrier | RQ1 | CSV/XLSX ingestion and validation | Parsing accuracy, error rate, latency |
| G2: Lack of predictive demand modelling | RQ2 | Weather/calendar forecasting engine | MAE, RMSE, MAPE against four-week average |
| G3: Labour-only allocation | RQ3 | Joint worker-equipment GA solver | SLA, asset utilisation, payroll variance |
| G4: Human constraint omission | RQ4 | Rest, shift, availability, and fairness constraints | Rest violations, Gini fairness, budget compliance |

---

# 8. Existing Solution Landscape and Comparison

## 8.1 Enterprise WFM and ERP Systems

**Representative examples mentioned in the source material:** UKG Pro (Kronos), SAP SuccessFactors, and KASO System.

**Typical strengths:**

- Enterprise-scale workforce administration.
- Extensive integration capabilities.
- Corporate budget controls and reporting.
- Multi-site workforce management.
- Complex compliance functionality.

**Limitations for the target environment:**

- Expensive licensing and implementation.
- Heavy POS/ERP integration requirements.
- Greater IT infrastructure and support overhead.
- May be financially inaccessible to small service businesses.

## 8.2 SME HR and E-HRM Portals

**Representative examples mentioned in the source material:** Deputy, 7shifts, Homebase, and BambooHR.

**Typical strengths:**

- Cloud dashboards.
- Digital calendars and shift administration.
- Leave and attendance management.
- Shift swaps and employee-facing scheduling.
- Lower overhead than enterprise systems.

**Limitations identified in the source material:**

- Often rely on static weekly templates or manager intuition.
- Limited predictive demand intelligence.
- Limited joint planning of shared assets across brands.
- Basic wage-percentage calculators and overtime alerts rather than full resource co-optimisation.

## 8.3 Mathematical Operations Research Solvers

**Representative approaches mentioned:** Gurobi, CPLEX, Mixed-Integer Linear Programming (MILP), and Column Generation.

**Typical strengths:**

- Formal mathematical constraints.
- Rigorous cost-minimisation objectives.
- Ability to represent complex allocation problems.

**Limitations identified in the source material:**

- Require structured, clean input matrices.
- May require specialist operations-research expertise.
- Can be computationally expensive for large coupled search spaces.
- Labour-only models may omit shared equipment.
- Rigid cost optimisation can fail to represent fatigue, preferences, and fairness.

## 8.4 Proposed Platform

The proposed platform aims to combine the useful aspects of the three categories:

- Accessible spreadsheet-first ingestion.
- Predictive hourly demand.
- Joint staff-and-equipment allocation.
- Explicit budget and legal constraints.
- Human-centred scheduling.
- Lower technical overhead.

## 8.5 Baseline Comparisons

The evaluation should use three operational baselines:

1. **Manual spreadsheet baseline:** Represents the current manager-led scheduling process.
2. **Four-week moving-average baseline:** Forecasts demand from recent historical averages without external weather covariates.
3. **Isolated labour-only heuristic:** Generates worker rosters without jointly enforcing shared equipment allocation.

The integrated platform should be compared against these baselines using consistent input scenarios and metrics.

---

# 9. Functional Requirements

The following requirements consolidate the explicit requirements and the capabilities described throughout the supplied materials.

| ID | Requirement | Description | Acceptance evidence |
|---|---|---|---|
| FR-01 | Import order data | Import historical service orders from CSV/XLSX files. | Valid files are parsed and records are structured correctly. |
| FR-02 | Import worker data | Import worker identifiers, skills, availability, and wage information. | Worker records and availability intervals are validated. |
| FR-03 | Import asset data | Import shared equipment, vehicles, tools, and inventory counts. | Asset types and inventory limits are available to the solver. |
| FR-04 | Validate uploaded data | Detect missing fields, invalid values, duplicates, and inconsistent identifiers. | Validation report identifies errors and affected rows. |
| FR-05 | Support multiple brands | Associate order and service data with brand or service-line identifiers. | Brand-level demand can be calculated separately. |
| FR-06 | Aggregate shared demand | Combine brand-level requirements for shared staff and equipment. | Consolidated hourly resource-demand profile is produced. |
| FR-07 | Forecast demand | Forecast hourly order volume and operational workload. | Forecast output is generated for the configured horizon. |
| FR-08 | Incorporate external covariates | Use weather and calendar/day-of-week information where available. | Feature pipeline includes the configured covariates. |
| FR-09 | Estimate labour requirements | Convert predicted workload into required labour hours or staffing capacity. | Hourly labour requirement is produced. |
| FR-10 | Estimate equipment requirements | Derive equipment or asset capacity requirements from forecast workload. | Hourly asset requirement is produced. |
| FR-11 | Generate joint rosters | Allocate staff and equipment together. | Generated roster contains compatible worker and asset assignments. |
| FR-12 | Enforce worker availability | Prevent assignments outside worker availability. | No generated assignment violates configured availability. |
| FR-13 | Enforce skill requirements | Assign workers only to services for which they are qualified. | Skill-incompatible assignments are rejected or penalised. |
| FR-14 | Enforce shift limits | Enforce configured maximum shift duration. | No accepted roster exceeds the configured maximum. |
| FR-15 | Enforce rest periods | Enforce configured minimum rest between shifts. | No accepted roster violates the configured rest requirement. |
| FR-16 | Enforce asset inventory | Prevent simultaneous allocation above available equipment counts. | No accepted roster exceeds asset inventory. |
| FR-17 | Enforce payroll budget | Keep combined payroll within the master budget cap where feasible. | Budget use and variance are calculated and displayed. |
| FR-18 | Calculate service coverage | Estimate the share of forecast demand that the roster can serve. | SLA coverage is calculated. |
| FR-19 | Calculate asset utilisation | Report productive equipment use against allocated equipment time. | Utilisation metrics are displayed. |
| FR-20 | Calculate schedule fairness | Measure distribution of shifts or hours across workers. | Gini fairness measure is calculated. |
| FR-21 | Explain forecast drivers | Show relevant weather/calendar and historical demand drivers. | Feature attribution or explanation view is available. |
| FR-22 | Flag uncertainty | Identify high-uncertainty forecast windows. | High-risk periods are visibly flagged. |
| FR-23 | Support manager editing | Allow a manager to inspect and adjust generated rosters. | Edits can be made before approval. |
| FR-24 | Require manager approval | Do not autonomously publish final schedules. | A clear approval step is required. |
| FR-25 | Report trade-offs | Show budget, SLA, asset, and fairness trade-offs. | Dashboard presents the key operational indicators. |
| FR-26 | Preserve experiment outputs | Store or export scenario inputs, settings, and results for evaluation. | Runs can be repeated and compared. |

---

# 10. Non-Functional Requirements

| ID | Area | Requirement |
|---|---|---|
| NFR-01 | Usability | The workflow should be usable by SME owners and managers without specialist operations-research knowledge. |
| NFR-02 | Performance | Ingestion, forecasting, and roster generation should complete within a practical operational timeframe. The proposal targets sub-minute end-to-end execution on standard CPU hardware; this must be verified experimentally. |
| NFR-03 | Data integrity | Uploaded information must be validated and normalised before it is used by forecasting or optimisation. |
| NFR-04 | Privacy | Worker availability, wage, and identifying information must be protected and minimised. |
| NFR-05 | Explainability | Forecast uncertainty, resource contention, and important scheduling trade-offs must be visible to managers. |
| NFR-06 | Reliability | The system should handle malformed files and incomplete data without silently generating misleading schedules. |
| NFR-07 | Reproducibility | Experiment configurations, scenario data, model settings, and solver parameters should be recorded. |
| NFR-08 | Accessibility | The dashboard should be usable across a range of users and should not rely on colour alone to communicate warnings. |
| NFR-09 | Maintainability | Ingestion, forecasting, optimisation, and presentation should be modular components. |
| NFR-10 | Security | Access to worker and business information should be controlled, and unnecessary personal data should not be retained. |

---

# 11. Data Requirements and Input Model

## 11.1 Main Data Categories

The system needs four primary operational datasets, supplemented by external covariates.

### A. Historical Orders

Potential fields:

| Field | Purpose |
|---|---|
| `order_id` | Unique order identifier |
| `brand_id` | Brand or business unit |
| `service_id` | Service category |
| `order_timestamp` | Date and time of order |
| `service_date` | Date on which service is required or performed |
| `quantity` | Order quantity or workload units |
| `duration_minutes` | Actual or estimated service duration |
| `location_or_region` | Regional context, where relevant and permitted |
| `status` | Order state, if available |

The exact schema should be finalised based on the operational data available. The project should not assume that all businesses record every field.

### B. Worker Profiles and Availability

Potential fields:

| Field | Purpose |
|---|---|
| `worker_id` | Unique worker identifier |
| `skills` | Services the worker can perform |
| `brand_eligibility` | Brands or service lines the worker can support |
| `availability_start` | Start of an available interval |
| `availability_end` | End of an available interval |
| `hourly_wage` or `wage_tier` | Payroll cost |
| `max_shift_duration` | Configured maximum shift length |
| `minimum_rest_period` | Required rest between shifts |
| `active_status` | Whether the worker is available for scheduling |

Sensitive information should be excluded unless it is genuinely required.

### C. Shared Equipment and Assets

Potential fields:

| Field | Purpose |
|---|---|
| `asset_id` | Unique equipment identifier |
| `asset_type` | Vehicle, machine, tool, or equipment category |
| `quantity` | Number of available units |
| `compatible_services` | Service lines that can use the asset |
| `availability` | Available time windows |
| `status` | Available, unavailable, or under maintenance |
| `capacity` | Relevant capacity measure, if applicable |

### D. Business and Budget Configuration

Potential fields:

- Business or group identifier.
- Brand identifiers.
- Master payroll budget.
- Planning date or scheduling horizon.
- Operating hours.
- SLA targets.
- Configured shift-duration limits.
- Minimum rest-period requirements.
- Service-to-skill mappings.
- Service-to-equipment mappings.

### E. Weather and Calendar Covariates

Potential features:

- Temperature.
- Rainfall or precipitation.
- Weather condition/category.
- Wind or other relevant weather variables where useful.
- Hour of day.
- Day of week.
- Weekend indicator.
- Public holiday or calendar-event indicator.
- Seasonal or time-based variables.

Weather fields should be selected based on relevance and data availability. The system should document the source and timestamp of weather information.

## 11.2 Data Strategy

The source proposal describes a three-tiered data strategy:

1. **Public open enterprise order logs:** Potentially useful for large-scale patterns, but may not represent small service-business operations directly.
2. **Synthetically calibrated SMB operational benchmarks:** The primary controlled evaluation source, designed around realistic order frequencies, worker availability, wage tiers, service types, and asset counts.
3. **Regional SME partner and weather covariate data:** Potential empirical data where legitimately available and permitted.

The synthetic benchmark should be the dependable fallback if partner data is unavailable.

## 11.3 Synthetic Dataset Generation

Synthetic scenarios should represent realistic small-business operating conditions.

Scenario dimensions may include:

- Number of brands.
- Number of service types.
- Order frequency.
- Hourly demand patterns.
- Demand volatility.
- Weather sensitivity by brand.
- Worker pool size.
- Worker skill combinations.
- Worker availability patterns.
- Wage tiers.
- Equipment types and counts.
- Equipment scarcity.
- Payroll budget tightness.
- Shift and rest constraints.

Synthetic assumptions must be documented. Synthetic results should not be presented as proof of real-world performance without appropriate qualification.

## 11.4 Data Quality and Preprocessing

The data pipeline should include:

1. File-type and file-structure checks.
2. Column mapping and schema validation.
3. Type conversion for timestamps, quantities, wages, and durations.
4. Identifier normalisation.
5. Duplicate detection.
6. Missing-value analysis.
7. Invalid-value detection.
8. Service and brand categorisation.
9. Time-zone and timestamp consistency checks where applicable.
10. Aggregation into hourly demand series.
11. Feature engineering for forecasting.
12. Construction of worker-availability and asset-capacity matrices.

All transformations should be traceable so that an evaluation run can be reproduced.

---

# 12. Forecasting Engine

## 12.1 Purpose

The forecasting engine predicts hourly service demand and converts it into estimated labour and equipment requirements.

## 12.2 Candidate Model Families

The literature review discusses several approaches:

### Classical linear and autoregressive models

Examples include:

- Ordinary Least Squares (OLS).
- Ridge Regression.
- Autoregressive and time-series approaches.

**Strengths:** Easier to interpret, relatively lightweight, and suitable as transparent baselines.

**Limitations:** May not capture complex non-linear relationships between weather, calendar patterns, and service demand.

### Deep learning and temporal sequence models

Examples include:

- Long Short-Term Memory (LSTM) networks.
- Temporal sequence transformers.

**Strengths:** Can model complex temporal relationships.

**Limitations:** May require more data, tuning, and computation than is appropriate for a lightweight SME prototype.

### Gradient-boosted decision-tree models

Examples include:

- XGBoost.
- LightGBM.
- Gradient Boosted Decision Trees (GBDT).
- NGBoost for probabilistic prediction.

**Strengths:** Can represent non-linear relationships across tabular features and can work with a practical feature-engineering pipeline.

**Proposed direction:** The conceptual architecture identifies a GBDT/NGBoost-style forecasting approach. The final model choice should be verified through controlled comparison rather than assumed in advance.

## 12.3 Forecast Features

Potential feature groups:

- Historical hourly demand.
- Lagged order volume.
- Rolling demand averages.
- Hour-of-day.
- Day-of-week.
- Weekend indicators.
- Calendar and seasonal indicators.
- Weather variables.
- Rolling weather features.
- Brand and service identifiers.

The model should forecast each brand or service category separately where their demand drivers differ.

## 12.4 Forecast Outputs

For each planning interval, the model should estimate:

- Expected order volume.
- Expected workload.
- Required labour hours.
- Required equipment capacity.
- Prediction interval or uncertainty measure.

The platform should distinguish predicted order volume from the derived resource requirements. The conversion from orders to labour and equipment should use service duration and service-resource mappings.

## 12.5 Forecast Baseline

The principal forecast baseline is a four-week historical moving average.

The proposed model should be compared against this baseline using the same chronological evaluation windows.

## 12.6 Forecast Metrics

### Mean Absolute Error (MAE)

\[
MAE = \frac{1}{n}\sum_{i=1}^{n}|y_i-\hat{y}_i|
\]

### Root Mean Squared Error (RMSE)

\[
RMSE = \sqrt{\frac{1}{n}\sum_{i=1}^{n}(y_i-\hat{y}_i)^2}
\]

### Mean Absolute Percentage Error (MAPE)

\[
MAPE = \frac{100}{n}\sum_{i=1}^{n}\left|\frac{y_i-\hat{y}_i}{y_i}\right|
\]

MAPE needs careful handling where actual demand is zero or close to zero. The evaluation should document how zero-demand observations are treated.

## 12.7 Asymmetric Demand-Spike Loss

Under-predicting demand during a surge can cause SLA failures and employee overload. The proposal therefore discusses an asymmetric squared-error loss that penalises under-prediction more heavily than over-prediction.

A representative formulation is:

\[
L(y,\hat{y}) =
\begin{cases}
\alpha(y-\hat{y})^2, & y>\hat{y}\\
\beta(y-\hat{y})^2, & y\leq\hat{y}
\end{cases}
\]

where \(\alpha\) is greater than \(\beta\) when under-prediction is considered more costly. The source proposal describes under-prediction as receiving twice the penalty of quiet-period over-prediction.

## 12.8 Uncertainty Estimation and Calibration

The detailed proposal discusses:

- Split Conformal Prediction.
- Prediction intervals.
- NGBoost-style probabilistic forecasting.
- Expected Calibration Error (ECE).
- Brier Score.
- Negative Log-Likelihood (NLL).
- Risk-coverage trade-offs.

The purpose is to estimate when a forecast is sufficiently reliable for automated roster generation and when the system should defer to human review.

### Selective deferral

If forecast variance exceeds a configured operational threshold:

\[
\sigma_t^2 > \theta_{\text{variance}}
\]

the platform should flag the affected time window and defer automatic roster generation or require explicit managerial review.

The threshold must be calibrated and evaluated. It should not be treated as a universal constant.

---

# 13. Joint Workforce and Equipment Optimisation

## 13.1 Why a Genetic Algorithm

The problem combines multiple decision dimensions:

- Worker selection.
- Worker skills.
- Worker availability.
- Shift start and duration.
- Equipment selection.
- Equipment inventory.
- Brand or service allocation.
- Payroll budget.
- Service coverage.
- Rest periods.
- Fairness.

This creates a constrained combinatorial search space. The proposal selects a Genetic Algorithm because it can explore populations of candidate schedules and combine multiple objectives using selection, crossover, mutation, penalties, and repair operations.

The project does not claim to invent a new Genetic Algorithm. Its intended contribution is the adaptation and evaluation of a joint worker-and-equipment scheduling framework for resource-constrained service businesses.

## 13.2 Candidate Chromosome Representation

A chromosome represents a candidate roster.

The proposed representation is:

\[
C_i = [Shift_1 \mid Shift_2 \mid \ldots \mid Shift_N]
\]

Each shift gene can contain:

\[
Gene = \{Worker\_ID,\ Asset\_ID,\ Brand/Service,\ Start\_Time,\ T_{shift}\}
\]

The exact gene structure may be refined during implementation, but it must represent the worker, relevant asset, time interval, and service allocation needed to verify feasibility.

## 13.3 Hard Constraints

Hard constraints define whether a roster is feasible.

### A. Worker availability

A worker cannot be assigned outside their declared availability.

### B. Skill compatibility

A worker must possess the skill or service eligibility required for the assigned task.

### C. Maximum shift duration

\[
T_{shift} \leq T_{max}
\]

The detailed proposal gives an illustrative maximum of 12 hours. The actual value must be configurable and verified against the applicable rules for the operating context.

### D. Mandatory rest period

\[
T_{rest} \geq T_{min\_rest}
\]

The detailed proposal gives an illustrative minimum rest period of 11 hours. This is a project parameter from the source material, not a universal legal rule. Deployment values must be configured for the relevant jurisdiction and employment context.

### E. Asset inventory ceiling

At any time interval, simultaneous assignments of an asset type must not exceed the available inventory.

\[
\sum_{j \in Assignments(a,t)} 1 \leq Inventory(a)
\]

### F. Payroll budget cap

The total roster payroll should remain within the configured master budget where a feasible solution exists.

\[
PayrollCost \leq MasterBudget
\]

The system should report when demand and constraints make full coverage impossible within the budget.

## 13.4 Multi-Objective Fitness Function

The source proposal gives a weighted fitness concept:

\[
Fitness =
w_1(SLA\_Coverage)
-w_2(Payroll\_Budget\_Variance)
-w_3(Asset\_Idle\_Time)
-w_4(Rest\_Violation\_Penalty)
-w_5(Gini\_Fairness\_Index)
\]

The weights \(w_1,\ldots,w_5\) represent the relative importance of each objective.

Implementation considerations:

- The objectives have different units and scales, so normalisation is needed before combining them.
- Legal and physical feasibility should be treated as hard constraints wherever possible.
- A large penalty can be used for infeasible candidate solutions that cannot be repaired.
- Fairness should be measured consistently and should not be allowed to override mandatory legal constraints.
- Weight sensitivity should be tested because different weights may produce different operational trade-offs.

## 13.5 GA Operations

The proposed solver may use:

1. **Initial population generation:** Create candidate rosters from available workers, assets, demand intervals, and constraints.
2. **Fitness evaluation:** Calculate service coverage, payroll cost, asset utilisation, fairness, and constraint penalties.
3. **Selection:** Prefer better-performing candidate rosters.
4. **Crossover:** Combine portions of parent rosters to produce candidate schedules.
5. **Mutation:** Change worker assignments, assets, start times, or shift durations.
6. **Repair:** Correct infeasible assignments where possible.
7. **Replacement:** Build the next population.
8. **Termination:** Stop after a configured generation count, convergence condition, or runtime limit.
9. **Output:** Return one or more feasible roster options with metrics and warnings.

## 13.6 Constraint Repair and Penalty Heuristics

Crossover and mutation can create invalid schedules. A repair layer should:

- Reassign workers where availability or skill conflicts occur.
- Reassign assets where inventory ceilings are exceeded.
- Adjust or remove shifts that exceed maximum duration.
- Repair rest-period violations where possible.
- Penalise unresolved violations.
- Preserve valid assignments where possible.

The detailed proposal discusses dynamic penalty functions to steer the population toward feasible rosters and reduce premature convergence.

## 13.7 Irregular Time Intervals

Real service shifts may have variable start times and durations. The solver should represent shifts as temporal intervals rather than assuming every shift uses an identical fixed block.

For every worker and asset, interval-overlap checks are required to prevent simultaneous incompatible assignments.

## 13.8 Optimisation Outputs

Each candidate roster should include:

- Worker assignments.
- Brand/service assignments.
- Equipment assignments.
- Start and end times.
- Total labour hours.
- Payroll cost.
- Payroll budget variance.
- SLA coverage.
- Equipment utilisation.
- Unallocated demand.
- Constraint violations.
- Fairness score.
- Solver runtime and convergence information.

---

# 14. Explainability and Decision Transparency

## 14.1 Purpose

Managers need to understand why the system predicts demand and why the solver recommends a particular allocation. A roster should not be presented as an unexplained answer.

## 14.2 Proposed Explainability Methods

The detailed proposal identifies:

- Tree-SHAP feature attribution.
- Temporal lag decomposition.
- Case-based concept prototypes or operational archetype matching.

### Tree-SHAP

Tree-SHAP can quantify the contribution of features such as weather, day of week, historical demand, and time of day to a model prediction.

### Temporal lag decomposition

This can help show how recent demand history contributes to a forecast.

### Concept prototypes

Generated demand patterns or rosters may be compared with previously observed or generated operational patterns to provide understandable examples.

## 14.3 Manager-Facing Explanations

The dashboard should make it possible to inspect:

- Why demand is forecast to increase.
- Which external factors are contributing to a prediction.
- Whether forecast uncertainty is high.
- Why a particular worker was selected.
- Why a particular asset was allocated.
- Which constraints prevent further allocation.
- Why the roster cannot fully cover forecast demand.
- How the proposed roster consumes the master budget.
- How the schedule distributes hours across workers.

Explanations should be faithful to the underlying model and solver. They should not imply certainty where the system only provides estimates.

---

# 15. Conceptual System Architecture

## 15.1 Architecture Overview

The detailed proposal describes five connected processing blocks.

```text
+----------------------------------------------------------+
|                 BLOCK 1: DATA INGESTION                  |
| CSV/XLSX uploads                                         |
| Order history, worker availability, wages, skills, assets|
| Schema validation, cleaning, normalisation               |
+----------------------------------------------------------+
                           |
                           v
+----------------------------------------------------------+
|              BLOCK 2: PREDICTIVE DEMAND ENGINE           |
| Historical order series + weather + calendar features    |
| Hourly demand and resource requirement forecasts         |
| Prediction intervals and uncertainty calibration         |
| High-uncertainty windows flagged for review               |
+----------------------------------------------------------+
                           |
                           v
+----------------------------------------------------------+
|          BLOCK 3: GENETIC ALGORITHM JOINT SOLVER         |
| Worker + asset + brand/service + time allocation         |
| Budget, availability, skills, shift and rest constraints |
| Asset inventory checks, repair and penalty heuristics    |
| Multi-objective fitness evaluation                       |
+----------------------------------------------------------+
                           |
                           v
+----------------------------------------------------------+
|              BLOCK 4: EXPLAINABILITY MODULE              |
| Tree-SHAP feature attribution                            |
| Temporal lag decomposition                               |
| Case-based operational concept prototypes                |
+----------------------------------------------------------+
                           |
                           v
+----------------------------------------------------------+
|        BLOCK 5: DECISION SUPPORT & HUMAN REVIEW          |
| Managerial dashboard                                     |
| Cost-capped rosters, SLA coverage, budget, asset metrics |
| Inspect, edit, fine-tune, and approve                    |
+----------------------------------------------------------+
```

## 15.2 Block 1 — Data Ingestion

Responsibilities:

- Accept CSV/XLSX uploads.
- Validate templates.
- Normalise order records.
- Structure worker and availability information.
- Structure wage information.
- Structure shared asset inventories.
- Map brands and services.
- Produce structured matrices or records for downstream modules.

## 15.3 Block 2 — Predictive Demand Engine

Responsibilities:

- Merge timestamped order history with weather and calendar features.
- Generate hourly forecasts.
- Estimate labour hours and equipment capacity.
- Produce prediction intervals.
- Calculate or expose uncertainty.
- Flag high-uncertainty windows.

The conceptual architecture names GBDT/NGBoost-style regression and Split Conformal Prediction as candidate components.

## 15.4 Block 3 — Joint Optimisation Solver

Responsibilities:

- Receive demand forecasts and uncertainty bounds.
- Represent worker-equipment pairings in candidate chromosomes.
- Enforce worker and asset constraints.
- Evaluate service coverage and payroll cost.
- Optimise equipment utilisation and schedule fairness.
- Apply repair and penalty heuristics.
- Produce feasible roster options.

## 15.5 Block 4 — Explainability Module

Responsibilities:

- Explain forecast feature contributions.
- Present relevant temporal patterns.
- Compare predictions with operational prototypes.
- Provide supporting information for managerial inspection.

## 15.6 Block 5 — Decision Support Interface

Responsibilities:

- Display forecast demand.
- Display proposed rosters.
- Show worker and equipment allocations.
- Show payroll budget consumption.
- Show SLA coverage.
- Show asset utilisation.
- Show fairness and constraint warnings.
- Allow managers to inspect and edit.
- Require explicit manager approval before publishing or exporting a final roster.

## 15.7 Indicative Software Layers

| Layer | Responsibilities |
|---|---|
| User interface | Upload inputs; inspect forecasts, rosters, and metrics; edit and approve |
| API/backend | Validate files; coordinate workflows; manage roster generation |
| Analysis/model engine | Forecast hourly demand and jointly schedule workers and assets |
| Data layer | Store scenario inputs, configurations, and results |
| Evaluation/reporting | Compare baselines and expose operational metrics |

The final technology stack is not fixed by the source material. Component choices should be made based on project requirements, implementation feasibility, and measured performance.

---

# 16. Evaluation and Benchmarking Strategy

## 16.1 Evaluation Philosophy

The system should not be evaluated only on whether it runs. It should be evaluated on whether it improves operational decisions, satisfies constraints, behaves robustly, and provides useful information to managers.

## 16.2 Evaluation Experiments

### Experiment 1 — Data Ingestion Performance

**Purpose:** Assess whether the spreadsheet-first pipeline can reliably structure heterogeneous SME inputs.

**Test cases:**

- Valid standard templates.
- Alternative column ordering where supported.
- Missing fields.
- Invalid timestamps.
- Duplicate records.
- Invalid identifiers.
- Missing worker availability.
- Invalid asset counts.

**Metrics:**

- Parsing accuracy.
- Ingestion error rate.
- Processing latency.

### Experiment 2 — Forecasting Accuracy

**Purpose:** Determine whether weather and calendar covariates improve hourly demand forecasts.

**Comparison:**

- Proposed covariate forecasting model.
- Four-week historical moving-average baseline.

**Metrics:**

- MAE.
- RMSE.
- MAPE.
- Asymmetric demand-spike loss.
- Calibration metrics where probabilistic predictions are produced.

### Experiment 3 — Joint Optimisation Performance

**Purpose:** Determine whether joint worker-and-equipment optimisation improves operational outcomes.

**Comparisons:**

- Manual spreadsheet roster.
- Isolated labour-only heuristic.
- Proposed joint GA solver.

**Scenario groups:**

- Low demand volatility.
- Medium demand volatility.
- High demand volatility.
- Tight and loose payroll budgets.
- Scarce and abundant equipment.

**Metrics:**

- SLA fulfilment.
- Payroll budget variance.
- Asset utilisation.
- Unallocated demand.
- Solver runtime.

### Experiment 4 — Constraint Satisfaction and Fairness

**Purpose:** Determine whether legal and human-centric constraints can be enforced without unacceptable budget or service trade-offs.

**Tests:**

- Maximum shift duration.
- Mandatory rest periods.
- Worker availability.
- Skill compatibility.
- Shared asset inventory.
- Fairness across workers.
- Solver convergence and repair effectiveness.

**Metrics:**

- Rest violation count.
- Shift-duration violation count.
- Asset-overallocation count.
- Availability/skill violation count.
- Gini coefficient of shift distribution.
- Payroll budget variance.

## 16.3 Time-Series Data Splitting

Random K-fold cross-validation is explicitly excluded for time-series evaluation because shuffling observations can introduce future-data leakage.

The proposal recommends chronological, expanding-window or rolling-horizon evaluation.

Example:

- Train on Months 1–12.
- Evaluate on Month 13.
- Expand the training window.
- Evaluate on the next chronological period.
- Repeat across the available time horizon.

The forecasting model must only use information that would have been available at the time of the forecast.

## 16.4 Baselines

| Baseline | Description | What it tests |
|---|---|---|
| Manual spreadsheet | Manager-led scheduling based on current practice | Practical improvement over manual processes |
| Four-week moving average | Static historical demand forecast | Value of weather/calendar covariates |
| Labour-only heuristic | Staff scheduling without shared equipment co-optimisation | Value of joint worker-and-asset allocation |

## 16.5 Core Operational Metrics

### SLA Fulfilment Rate

Percentage of predicted customer order volume covered by scheduled staff-equipment pairings.

\[
SLA\ Coverage =
\frac{Orders\ Covered}{Predicted\ Orders}\times 100\%
\]

The exact definition of an order being “covered” must be consistent across all baselines.

### Payroll Budget Variance

Difference between roster payroll expenditure and the master budget cap.

\[
Budget\ Variance = Roster\ Payroll - Master\ Budget
\]

Both absolute currency variance and percentage variance should be reported.

### Shared Asset Utilisation

The source proposal defines equipment utilisation as productive service hours divided by total allocated equipment hours:

\[
\eta = \frac{T_{service}}{T_{total}}\times 100\%
\]

The calculation should specify whether the denominator includes reserved, allocated, or total available equipment time.

### Legal Compliance

Count of violations of configured shift and rest constraints.

The target for accepted rosters is zero violations of hard constraints.

### Schedule Fairness

The proposal uses the Gini coefficient of shift distribution across workers.

The project should specify whether fairness is calculated over:

- Total shifts.
- Total hours.
- Paid hours.
- Workload-weighted hours.

The selected definition must be used consistently.

## 16.6 Calibration and Risk Metrics

For probabilistic forecasts, the proposal identifies:

- Expected Calibration Error (ECE).
- Brier Score.
- Negative Log-Likelihood (NLL).
- Risk-coverage trade-offs.

If uncertainty is too high, the system should defer the roster decision to a manager rather than presenting a low-confidence result as reliable.

## 16.7 Explainability Evaluation

The proposal suggests evaluating Tree-SHAP explanation stability under minor feature noise and temporal consistency across rolling 24-hour horizons.

Possible checks:

- Do similar input conditions produce reasonably stable explanations?
- Do the most important features make operational sense?
- Are explanations consistent with model behaviour?
- Do explanations help managers identify why demand is predicted to change?

## 16.8 Robustness and Sensitivity

Stress-test the system across:

- Low versus high demand volatility.
- Tight versus loose payroll budgets.
- Scarce versus abundant equipment.
- Different worker pool sizes.
- Different skill distributions.
- Different rest and shift constraints.
- Weather forecast uncertainty.
- Different GA parameter settings.

## 16.9 Statistical Reporting

The detailed proposal recommends reporting 95% bootstrap confidence intervals for performance results.

Where repeated synthetic scenarios are used, report the number of repetitions, random seeds, scenario-generation assumptions, and aggregation method.

## 16.10 Performance Target

The detailed proposal identifies sub-minute end-to-end execution on standard CPU hardware as a target for ingestion, forecasting, and GA optimisation. This is a target to validate, not an established result.

---

# 17. Testing and Quality Assurance

## 17.1 Unit and Component Tests

Test each module independently:

- CSV/XLSX parser.
- Schema validation.
- Data normalisation.
- Feature engineering.
- Forecast generation.
- Forecast uncertainty calculation.
- GA chromosome operations.
- Fitness calculation.
- Constraint checking.
- Repair operations.
- Metric calculation.

## 17.2 Integration Tests

Verify the complete workflow:

```text
Upload files
    -> Validate and normalise data
    -> Build forecasting features
    -> Generate hourly demand forecasts
    -> Estimate resource requirements
    -> Run joint optimisation
    -> Calculate operational metrics
    -> Display roster and explanations
    -> Manager edits and approves
```

## 17.3 Requirements-Based System Tests

Maintain traceability from:

- Research gap.
- Research question.
- Requirement.
- Architecture component.
- Test case.
- Evaluation metric.

## 17.4 Data and Model Tests

Test for:

- Malformed files.
- Missing values.
- Invalid timestamps.
- Duplicate records.
- Impossible service durations.
- Temporal leakage.
- Forecast errors.
- Uncalibrated prediction intervals.
- Unexpected model behaviour under demand spikes.

## 17.5 Solver Tests

Test that:

- A worker is not assigned outside availability.
- A worker is not assigned to an incompatible service.
- A worker is not assigned overlapping shifts.
- Maximum shift duration is respected.
- Minimum rest is respected.
- Equipment inventory is not exceeded.
- Payroll cost is calculated correctly.
- The solver reports infeasibility or unmet demand where appropriate.
- Repair operations do not silently create new violations.

## 17.6 Usability, Accessibility, and Security Checks

Assess:

- Whether managers can understand the workflow.
- Whether forecast uncertainty is visible.
- Whether constraint violations are understandable.
- Whether roster edits are clear.
- Whether approval is explicit.
- Whether keyboard and accessibility needs are considered.
- Whether worker and wage information is protected.

---

# 18. Responsible Use, Privacy, and Governance

## 18.1 Human-in-the-Loop Requirement

The system is an augmented decision-support tool, not an autonomous manager replacement.

Managers must be able to:

- Inspect forecasts.
- Inspect generated rosters.
- Understand warnings and trade-offs.
- Edit assignments.
- Reject unsuitable recommendations.
- Approve the final roster.

The platform should not automatically publish schedules.

## 18.2 Worker Privacy

Worker availability, wage rates, and contact details can be sensitive.

Controls should include:

- Data minimisation.
- Role-appropriate access.
- Secure handling of uploaded files.
- Limited retention.
- Avoidance of unnecessary identifiers in experiment data.
- Synthetic or de-identified data for evaluation wherever possible.

## 18.3 Legal and Labour Constraints

The source proposal uses illustrative constraints of:

- Maximum shift duration: 12 hours.
- Minimum rest period: 11 hours.

These are proposal parameters and must not be treated as universally applicable legal rules. Actual limits must be configurable and verified for the relevant jurisdiction, contract, and type of work before operational use.

## 18.4 Fairness and Employee Welfare

The system should not optimise payroll at the expense of unreasonable schedules.

It should consider:

- Worker availability.
- Rest periods.
- Skill compatibility.
- Distribution of shifts or hours.
- Excessive concentration of work.
- Explainable reasons for assignments.

The Gini coefficient is proposed as one fairness measure, but it does not capture every dimension of workplace fairness. Results should be interpreted with that limitation in mind.

## 18.5 Safety and Service Reliability

Incorrect forecasts or rosters may lead to:

- SLA failures.
- Equipment shortages.
- Worker overload.
- Unfair scheduling.
- Operational disruption.

The platform should expose uncertainty and constraints and require managerial review for risky cases.

## 18.6 Data and Research Integrity

- Document synthetic data-generation assumptions.
- Verify external sources and technical claims.
- Keep model and experiment configurations.
- Record changes to requirements and algorithms.
- Distinguish observed evidence from assumptions.
- Report limitations and unsuccessful experiments.
- Do not present synthetic evaluation as live operational validation.

---

# 19. Scope and Boundaries

## 19.1 Included

- POS-free CSV and spreadsheet ingestion.
- Historical order-log processing.
- Worker availability and skills.
- Wage information.
- Shared asset inventories.
- Multi-brand and multi-service demand representation.
- Weather and calendar covariate forecasting.
- Hourly labour and equipment requirement estimation.
- Joint staff-and-equipment Genetic Algorithm optimisation.
- Payroll budget constraints.
- Shift-duration and rest constraints.
- Worker availability and skill constraints.
- Shared equipment inventory constraints.
- Schedule fairness measurement.
- Forecast uncertainty and selective deferral.
- Explainability.
- Manager-facing decision-support dashboard.
- Manual review, editing, and approval.
- Synthetic benchmark evaluation.
- Comparison against manual and labour-only baselines.

## 19.2 Excluded from the Initial Scope

- Direct POS cash-register hardware integration.
- Direct enterprise ERP database synchronisation.
- GPS tracking of employees or vehicles.
- Fully autonomous managerial decisions.
- Autonomous roster publication.
- Long-term strategic capital expenditure decisions.
- Equipment purchasing decisions.
- Permanent employment contract negotiations.

## 19.3 Key Assumptions

The proposal relies on several assumptions that should be tested or documented:

1. Historical order records are sufficiently representative to support demand modelling.
2. Worker availability and skills can be represented in a structured format.
3. Wage rates or wage tiers are available for payroll calculations.
4. Equipment inventories can be represented with reliable counts and compatibility information.
5. Weather and calendar data can be aligned with historical demand timestamps.
6. Service durations or workload conversion factors can be estimated.
7. Synthetic scenarios can be calibrated to plausible small-business operating parameters.
8. A manager is available to inspect and approve proposed rosters.
9. The configured budget and labour constraints accurately represent the scenario being evaluated.

## 19.4 Limitations

Potential limitations include:

- Synthetic data may not represent all real operating conditions.
- Weather relationships may differ across brands and regions.
- Historical data may be sparse or inconsistent.
- Forecasting errors can affect downstream optimisation.
- GA results may depend on parameter settings and random initialisation.
- Multi-objective weights can change the preferred roster.
- A feasible roster may not exist under severe budget or resource constraints.
- The proposed fairness metric cannot capture every employee preference or welfare concern.
- A prototype evaluated computationally does not establish production readiness.
- Legal parameters must be verified for each deployment context.

---

# 20. Technical Challenges and Mitigations

| Challenge | Why it is difficult | Proposed mitigation |
|---|---|---|
| Heterogeneous spreadsheet data | SMEs use inconsistent formats, timestamps, and categories | Standard templates, validation, normalisation, clear error reporting |
| Sparse or incomplete order history | Missing durations and irregular records can weaken forecasts | Synthetic calibrated benchmarks, data-quality reporting, robust preprocessing |
| Weather alignment | Weather and order data may use different timestamps or geographic granularity | Consistent time alignment, documented regional mapping, lagged and rolling features |
| Forecast noise | Short-term weather changes can distort demand estimates | Forecast evaluation, calibration, uncertainty intervals, selective deferral |
| Combinatorial search | Joint staff and asset scheduling creates a large search space | Tailored chromosome, repair operators, penalty functions, bounded runtime |
| Premature GA convergence | Population may converge to poor candidate rosters | Parameter tuning, diversity controls, multiple runs, sensitivity analysis |
| Multi-objective trade-offs | Cost, service, utilisation, and fairness may conflict | Normalised objective terms, explicit weights, Pareto/trade-off reporting where feasible |
| Evaluation without live deployment | Live experiments may disrupt business operations | Synthetic scenarios, repeatable experiments, expert walkthroughs where appropriate |
| Data privacy | Worker availability and wages can identify employees | Synthetic/de-identified evaluation data, minimisation, access controls |
| Scope growth | POS, GPS, automation, and wider HR features can expand the project | Keep initial scope focused on ingestion, forecast, joint solver, and manager review |

---

# 21. Development and Delivery Plan

The project should be built incrementally, with a working proof of concept before full integration.

## Stage 1 — Requirements and Data Foundations

- Finalise target use cases and operating assumptions.
- Define brand, service, worker, wage, and asset entities.
- Define standard CSV/XLSX templates.
- Implement file validation and normalisation.
- Generate initial synthetic datasets.
- Verify that the pipeline can produce structured hourly order and resource data.

**Milestone:** Reliable ingestion proof of concept.

## Stage 2 — Forecasting Prototype

- Build the historical demand baseline.
- Engineer time, calendar, and weather features.
- Implement candidate forecasting model(s).
- Add chronological evaluation.
- Compare against the four-week moving average.
- Record accuracy and uncertainty metrics.

**Milestone:** Forecasting module with reproducible baseline comparisons.

## Stage 3 — Optimisation Prototype

- Define the chromosome and gene representation.
- Implement worker and asset constraints.
- Implement payroll and service coverage calculations.
- Add fitness evaluation.
- Add crossover and mutation.
- Add repair and penalty operations.
- Test feasibility and convergence.

**Milestone:** Joint staff-and-equipment solver producing inspectable roster options.

## Stage 4 — Integrated Decision-Support Prototype

- Connect ingestion, forecasting, and optimisation.
- Build manager-facing views.
- Display forecast uncertainty.
- Display roster and operational metrics.
- Add roster editing and approval.
- Ensure no autonomous publication.

**Milestone:** End-to-end prototype.

## Stage 5 — Testing and Evaluation

- Run unit and integration tests.
- Run requirements-based system tests.
- Run all four evaluation experiments.
- Compare baselines.
- Run ablation and sensitivity analysis.
- Report confidence intervals and limitations.

**Milestone:** Reproducible evaluation package.

## Stage 6 — Refinement and Finalisation

- Review operational trade-offs.
- Refine usability and explanations.
- Document assumptions and limitations.
- Verify citations and technical claims.
- Prepare demonstration scenarios and outputs.

**Milestone:** Documented and demonstrable project prototype.

---

# 22. Risk Register

| Risk | Likelihood / impact | Mitigation | Fallback |
|---|---|---|---|
| Operational data unavailable or weak | Medium / High | Validate synthetic scenarios and data requirements early | Use calibrated synthetic datasets and narrow scenario scope |
| Forecast model underperforms | Medium / High | Establish a baseline first; compare candidate models | Use a simpler regression or time-series model and report results transparently |
| GA underperforms or converges prematurely | Medium / High | Tune incrementally, test repair logic, repeat runs | Use a simpler heuristic as a transparent fallback comparator |
| Scope expands | Medium / Medium | Prioritise ingestion, forecast, joint solver, and manager review | Deliver the core pipeline and exclude non-essential features |
| Privacy issue | Low–Medium / High | Minimise personal data and use synthetic/de-identified datasets | Avoid personal data and use an expert walkthrough instead of participant data |
| Weather data is unavailable or misaligned | Medium / Medium | Define time and regional alignment rules | Evaluate calendar and historical features separately |
| Solver cannot find a feasible roster | Medium / High | Diagnose binding constraints and test scenario feasibility | Report unmet demand and infeasibility; do not silently relax hard constraints |
| Evaluation is not reproducible | Medium / Medium | Record seeds, configurations, datasets, and versions | Repeat experiments using a controlled benchmark package |
| Runtime exceeds target | Medium / Medium | Profile modules and constrain search runtime | Reduce search size or use a simpler solver configuration, reporting the trade-off |

---

# 23. Literature and Technical Approaches Referenced

The supplied materials discuss the following literature and technology themes. The full bibliographic details should be maintained in a separate verified reference list; this document does not invent missing publication metadata.

## 23.1 Named Research References

- **Bulková et al. (2025):** Referenced in relation to graphical crew rostering and future directions for predictive workload modelling and constraint-based optimisation.
- **Tripathi et al. (2025):** Referenced in relation to future work in paperless, predictive workload modelling and co-optimisation of staff and equipment availability.
- **Lin & Lai (2020):** Referenced in relation to Genetic Algorithms and improving productivity of existing cross-trained crews under strict budget constraints.

The supplied short notes and presentation cite Bulková et al. (2025) and Lin & Lai (2020). The detailed proposal also mentions Tripathi et al. (2025). Verify exact titles, venues, page ranges, and publication details from the original sources before using them in formal publications.

## 23.2 Technology and Method Families Discussed

### Workforce management and HR systems

- UKG Pro / Kronos.
- SAP SuccessFactors.
- KASO System.
- Deputy.
- 7shifts.
- Homebase.
- BambooHR.

### Exact optimisation

- Gurobi.
- CPLEX.
- Mixed-Integer Linear Programming.
- Set Partitioning.
- Column Generation.

### Heuristic and metaheuristic optimisation

- Constraint Programming.
- Tabu Search.
- Local Search.
- Genetic Algorithms.

### Forecasting

- OLS.
- Ridge Regression.
- Autoregressive/time-series models.
- LSTM.
- Temporal sequence transformers.
- XGBoost.
- LightGBM.
- Gradient Boosted Decision Trees.
- NGBoost.

### Uncertainty and calibration

- Split Conformal Prediction.
- Deep Ensembles.
- Monte Carlo Dropout.
- Evidential methods.
- Expected Calibration Error.
- Brier Score.
- Negative Log-Likelihood.

### Explainability

- Integrated Gradients.
- DeepLIFT.
- LIME.
- Tree-SHAP.
- Temporal lag decomposition.
- Concept prototypes.

### Hyperparameter optimisation

- Manual search.
- Grid Search.
- Random Search.
- Bayesian optimisation.
- Tree-structured Parzen Estimators (TPE).

These are methods discussed in the source material, not a requirement to implement all of them. The implementation should prioritise a feasible, testable set.

---

# 24. Important Implementation Decisions to Resolve

The supplied documents describe the intended approach but leave some engineering decisions open. These should be explicitly resolved during implementation.

1. **Forecasting model:** Select the primary model after comparing candidate approaches against the four-week moving average.
2. **Forecast target:** Decide whether to forecast orders, workload minutes, labour hours, equipment units, or multiple targets.
3. **Order-to-resource conversion:** Define how service categories and historical durations translate into worker and equipment requirements.
4. **Planning interval:** Confirm whether the roster is generated in 15-minute, 30-minute, hourly, or another interval.
5. **Scheduling horizon:** Confirm whether the prototype plans a day, week, or another period.
6. **Multi-brand budget:** Define whether the master budget is a single group-level cap, with optional brand-level sub-budgets.
7. **Asset compatibility:** Define whether assets are interchangeable or restricted to particular service types.
8. **Worker assignment rules:** Define whether a worker can perform multiple services within one shift and how travel or transition time is represented, if applicable.
9. **GA configuration:** Select population size, generations, selection strategy, crossover, mutation, elitism, and termination rules.
10. **Fitness scaling:** Normalise the objective terms and document the selected weights.
11. **Hard versus soft constraints:** Decide which constraints are never relaxable and which may be reported as trade-offs.
12. **Uncertainty threshold:** Calibrate the selective-deferral threshold using validation data.
13. **Fairness definition:** Decide whether Gini is applied to shifts, total hours, or workload-weighted hours.
14. **Infeasibility handling:** Define how the system reports unmet demand when constraints prevent full coverage.
15. **Manager edits:** Decide whether manual edits trigger a complete re-optimisation or only local validation.
16. **Data retention:** Define what input files and run results are stored, for how long, and who can access them.
17. **External weather source:** Select a legitimate source and document its coverage, granularity, and limitations.
18. **Currency and wage model:** Define wage units, overtime treatment, and whether wage tiers vary by service, time, or worker.
19. **Asset time accounting:** Define how setup, cleaning, charging, travel, maintenance, and downtime affect asset availability if those factors are relevant.
20. **Evaluation scope:** Keep synthetic experiments distinct from any later real-world pilot.

---

# 25. Consolidated End-to-End Workflow

```text
1. Business configuration
   - Define brands and services
   - Define master budget
   - Define operating hours and scheduling horizon
   - Define worker and asset rules

2. Data upload
   - Historical orders
   - Worker profiles and availability
   - Wage information
   - Shared equipment inventory

3. Data validation
   - Validate schemas and values
   - Identify missing or invalid records
   - Normalise timestamps and identifiers
   - Build structured operational datasets

4. Demand feature preparation
   - Aggregate historical orders
   - Add time and calendar features
   - Align weather covariates
   - Build brand/service-level feature sets

5. Demand forecasting
   - Predict hourly demand by brand/service
   - Estimate labour and equipment requirements
   - Generate uncertainty intervals
   - Flag high-uncertainty periods

6. Resource aggregation
   - Aggregate demand across brands
   - Identify pooled worker requirements
   - Identify shared equipment requirements

7. Joint optimisation
   - Generate candidate rosters
   - Assign workers and assets
   - Enforce availability, skills, rest, shift, budget, and inventory rules
   - Evaluate SLA, cost, utilisation, and fairness
   - Repair or penalise infeasible candidates

8. Explainability and reporting
   - Show demand drivers
   - Show resource constraints
   - Show payroll and SLA trade-offs
   - Show fairness and utilisation metrics

9. Manager review
   - Inspect roster
   - Edit assignments
   - Review warnings
   - Approve or reject

10. Evaluation and learning
    - Store experiment configuration
    - Compare with baselines
    - Analyse metrics and limitations
    - Refine models and solver settings
```

---

# 26. Definition of a Successful Prototype

A successful prototype should demonstrate the following:

- It can ingest standardised POS-free order, worker, wage, and asset files.
- It can validate and report common data-quality problems.
- It can preserve brand-level demand while aggregating shared-resource requirements.
- It can generate hourly forecasts using historical and external covariate features.
- It can compare the forecast with a four-week moving-average baseline.
- It can estimate labour and equipment requirements.
- It can generate candidate rosters that jointly allocate workers and equipment.
- It can enforce configured availability, skill, shift, rest, budget, and asset constraints.
- It can report when full demand coverage is impossible.
- It can measure SLA coverage, payroll variance, asset utilisation, and schedule fairness.
- It can flag uncertain demand windows.
- It can provide explanations that help a manager inspect the results.
- It can allow managers to edit and approve rosters.
- It can be evaluated through repeatable synthetic scenarios and baseline comparisons.
- It can report limitations honestly, including cases where the proposed approach does not outperform a baseline.

---

# 27. Project Positioning

The project is best understood as an integrated operational decision-support framework, rather than simply an employee scheduling application or an equipment inventory system.

Its distinguishing focus is the connection between:

1. **Demand prediction** — estimating what each brand or service line is likely to need.
2. **Workforce planning** — identifying which workers are available and qualified.
3. **Shared equipment planning** — identifying which physical resources are available at the same time.
4. **Financial control** — respecting a combined payroll budget.
5. **Human-centred constraints** — respecting rest, availability, and fair workload distribution.
6. **Managerial governance** — making recommendations inspectable and retaining human approval.

The central contribution is the integration and evaluation of POS-free ingestion, covariate demand forecasting, and joint staff-equipment Genetic Algorithm optimisation for resource-constrained service businesses.

---

# 28. Source Consolidation Notes

This Markdown document consolidates the three supplied project materials:

- The short project notes, which provide the comparison matrix, concise problem statement, four research gaps, and three-pillar solution outline.
- The detailed proposal, which provides the expanded problem context, research questions, objectives, data strategy, literature and technology review, algorithmic design, evaluation strategy, and five-block conceptual architecture.
- The proposal presentation, which provides the requirements, stakeholder mapping, architecture layers, baselines, testing strategy, project stages, risks, and responsible-use considerations.

Institution names, programme and module codes, student identifiers, supervisor details, declarations, acknowledgements, submission instructions, and other institution-specific administrative content have been excluded.

Where the source documents describe a value as an example or proposed target—such as a 12-hour maximum shift, 11-hour minimum rest, or sub-minute execution—the value is retained as a configurable proposal parameter or target, not represented as a universally applicable fact or an achieved result.

Where the source materials mention candidate technologies or methods, they are listed as options discussed in the project rather than being treated as all mandatory implementation requirements.
