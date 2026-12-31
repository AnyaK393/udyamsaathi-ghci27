# UdyamSaathi — Network Tab Implementation

We are now working on the Network module of UdyamSaathi.

The objective is to create a functional, personalized business ecosystem connecting founders with relevant mentors and suppliers, with mutual-consent-based WhatsApp communication.

I am the only developer. Prioritize reliability, simplicity, maintainability and hackathon demo readiness.

## 1. Before implementation

Inspect the existing Network frontend, backend routes, database models, authentication, role permissions, seed data and founder profile.

Identify what already works and reuse it.

- Do not rebuild the backend.
- Do not introduce a new database or authentication system.
- Do not unnecessarily change existing API contracts.
- Preserve existing accounts, conversations and founder data.
- Use non-destructive database migrations if additional fields are required.
- Do not reset the database.
- Do not modify Co-Founder, Capital or My Docs functionality.
- Do not change the existing AI provider configuration.
- Follow existing UI components and design tokens. Separate visual design decisions have already been made.

Implement the following requirements incrementally.

## 2. Founder Network experience

The Network tab should contain four sections:

1. For You
2. Mentors
3. Suppliers
4. My Connections

Provide a search bar that supports searching by name, business category, expertise, products and location.

All sections must support Marathi, Hindi and English according to the user's selected language.

### For You

Display personalized mentor and supplier recommendations based on the authenticated founder's existing business profile and information collected by the AI Co-Founder.

Use available information such as:

- Business category and stage.
- Products or services.
- Founder location.
- Preferred language.
- Available capital.
- Current business challenges.
- Expansion goals.
- Supplier requirements.
- Mentorship requirements.

For each recommendation, explain why that person or business is relevant to the founder.

Example:

A pickle business founder has high packaging costs. Recommend a packaging supplier accepting small orders and a mentor experienced in growing home-based food businesses.

This is an illustrative example, not a hardcoded recommendation.

If the founder has not completed their Co-Founder conversation, display general discoverable profiles instead of an empty screen.

### Mentors

Display available mentors with:

- Name and profile image or initials.
- Professional background.
- Business expertise.
- Industries supported.
- Years of experience.
- Location.
- Languages spoken.
- Availability.
- Short description.
- Mentorship format, such as voice calls or WhatsApp guidance.
- View Profile button.
- Request Connection button.

Allow filtering by industry, expertise, language and location.

### Suppliers

Display available suppliers with:

- Business name.
- Business category.
- Products and services.
- Location.
- Languages supported.
- Indicative product prices where available.
- Minimum order quantity where applicable.
- Delivery or pickup availability.
- Short business description.
- View Profile button.
- Request Connection button.

Allow filtering by product category, location and small-order availability.

Do not invent prices or product details at runtime.

### My Connections

Display:

- Incoming requests.
- Outgoing requests.
- Pending requests.
- Accepted connections.
- Declined requests.

Clearly communicate the status of each connection.

Allow users to withdraw pending outgoing requests and disconnect from accepted connections.

Do not display private contact details before mutual consent.

## 3. Seed realistic demo data

The Network must not be empty.

Extend the existing seed mechanism with approximately:

- 15 fictional mentors.
- 25 fictional suppliers.

Cover multiple business categories, including:

- Homemade food, pickles, papad and spices.
- Tailoring and clothing.
- Handicrafts.
- Beauty and personal care.
- Dairy and agriculture.
- Retail.
- Mobile repair and local services.
- Packaging and logistics.
- Accounting and business registration guidance.
- Digital marketing and WhatsApp-based selling.

Include realistic locations across Maharashtra and nearby regions.

Ensure diversity in languages, experience, expertise, product offerings, price ranges and minimum order quantities.

Include suppliers suitable for founders with limited capital.

Important:

- All fictional profiles must be clearly labelled as demo profiles.
- Do not claim fictional businesses are genuinely verified.
- Use synthetic contact details and never accidentally contact real people.
- Preserve existing seeded accounts, including Sunita.
- Make the seed operation idempotent so repeated execution does not create duplicate profiles.
- Create at least one usable mentor account and one usable supplier account for demonstrating the complete connection workflow.
- Document their demo login credentials in the existing development/demo configuration, not production UI.

## 4. Intelligent matchmaking

Implement a lightweight hybrid recommendation system.

Do not introduce a vector database, new infrastructure or expensive AI calls unless genuinely necessary.

### Step A: Deterministic candidate selection

Retrieve real candidate records from the existing database.

Rank candidates using available founder information:

- Industry relevance.
- Product or expertise relevance.
- Location proximity.
- Language compatibility.
- Budget compatibility.
- Minimum order compatibility.
- Availability.
- Current business challenges.

Only evaluate criteria for which sufficient information exists.

Missing information should not automatically disqualify a candidate.

### Step B: Gemini-assisted explanation

Use the existing Gemini integration to generate short, personalized explanations for the strongest matches.

Provide Gemini with the actual candidate records and relevant founder context.

Gemini must not invent:

- Mentors.
- Suppliers.
- Profile IDs.
- Prices.
- Qualifications.
- Availability.
- Contact information.
- Business verification status.

Validate all recommended profile IDs against the database.

If Gemini is unavailable, retain functional deterministic recommendations and explain the match using actual matching criteria. Clearly distinguish this from an AI-generated explanation.

Avoid unnecessary repeated Gemini calls whenever the Network tab opens. Reuse recommendations until relevant founder information changes or the user explicitly refreshes them.

## 5. Integration with Co-Founder

Use the existing persistent founder profile as the shared source of business information.

Do not create a second independent founder profile for Network.

When the founder updates their business information through the Co-Founder conversation, Network recommendations should reflect the updated information.

Examples:

- A founder struggling with packaging costs receives relevant packaging suppliers.
- A founder starting a tailoring business receives textile suppliers and experienced tailoring mentors.
- A founder struggling with customer acquisition receives relevant marketing mentors.
- A founder with limited capital receives suppliers offering smaller minimum orders.

Where the existing Co-Founder supports actionable steps, allow supported navigation to the Network tab or relevant profile.

Do not create broken routes or modify unrelated Co-Founder logic.

If structured founder information is not yet available, gracefully fall back to general discovery.

## 6. Connection request workflow

Implement a genuine backend-persisted connection system.

The intended workflow is:

Founder discovers a profile → Sends a connection request → Mentor or supplier receives the request → Accepts or declines → Both users see the updated status → WhatsApp communication becomes available after acceptance.

### Sending a request

The founder should be able to send a connection request with an optional introductory message.

The message may include a short business introduction generated from confirmed founder information, but the founder must be able to review and edit it before sending.

Do not expose sensitive financial information automatically.

After sending:

- Persist the request in the database.
- Display Pending status.
- Make the request visible to the recipient.
- Prevent duplicate active requests.
- Allow withdrawal while pending.

### Receiving a request

The mentor or supplier should see:

- Founder's name.
- Business category.
- Location.
- Short business introduction.
- Reason for connecting.
- Request date.
- Accept button.
- Decline button.

Only expose information necessary for evaluating the request.

### Connection states

Support clear connection states:

- Pending.
- Accepted.
- Declined.
- Withdrawn.
- Disconnected.

Enforce valid state transitions on the backend.

The request recipient must be the only person authorized to accept or decline that request.

The sender must be the only person authorized to withdraw their pending request.

Either connected party may disconnect after acceptance.

Validate permissions server-side rather than relying only on frontend controls.

Connection state must persist across app restarts and account changes.

## 7. WhatsApp integration

Once the recipient accepts the request, mutual consent has been established.

Display a green Chat on WhatsApp button to both parties.

Requirements:

- Use standard WhatsApp deep links.
- Validate and normalize contact numbers.
- Open WhatsApp with an optional prefilled introduction message.
- Allow the user to review the message before sending.
- Never send WhatsApp messages automatically.
- Do not expose phone numbers through public directory APIs.
- Do not return private contact information before an accepted connection.
- Disable contact access after disconnection.
- Handle devices without WhatsApp installed gracefully.

For synthetic demo profiles, use an explicitly configured, developer-approved test contact or a safe simulated handoff. Never open chats with randomly generated real-world phone numbers.

Clearly distinguish simulated demo handoffs from genuine WhatsApp connections.

Do not build an internal messaging platform or integrate the WhatsApp Business API for this MVP.

## 8. Mentor dashboard

Reuse the existing mentor role and authentication.

A mentor should be able to:

- View and edit their professional profile.
- Manage expertise and supported industries.
- Set preferred languages.
- Set availability.
- Receive connection requests.
- Accept or decline requests.
- View accepted founder connections.
- Open WhatsApp after mutual consent.
- Disconnect from an existing connection.

The dashboard must load data belonging to the authenticated mentor, not a hardcoded seeded identity.

Changes to the mentor profile should be reflected in the founder directory.

## 9. Supplier dashboard

Reuse the existing supplier role and authentication.

A supplier should be able to:

- View and edit their business profile.
- Manage products and services.
- Update indicative prices.
- Update minimum order quantities.
- Set delivery availability.
- Receive founder connection requests.
- Accept or decline requests.
- View accepted founder connections.
- Open WhatsApp after mutual consent.
- Disconnect from an existing connection.

Changes to the supplier profile should be reflected in the founder directory.

Do not implement shopping carts, payments, order management or inventory management in this task.

## 10. Backend reliability and security

Reuse existing routes, services and database models wherever possible.

Only add missing functionality.

Ensure:

- All protected endpoints require valid authentication.
- The authenticated user's identity is derived from their session, not a trusted client-supplied user ID.
- Role-based authorization is enforced.
- Users cannot access another user's private requests.
- Users cannot edit another user's profile.
- Users cannot approve their own outgoing requests.
- Duplicate requests are prevented at the database or transactional service level.
- Connection updates are atomic.
- Existing account data remains intact.
- API response structures are consistent.
- Existing frontend and backend contracts remain compatible wherever possible.
- No API keys or private contact information are logged.
- Account switching clears previous account-specific cached data.
- Public profile responses exclude passwords, private phone numbers and other sensitive fields.

Use appropriate database constraints and indexes without introducing unnecessary complexity.

## 11. Frontend reliability

Every button must have a functional purpose.

Handle:

- Loading states.
- Empty search results.
- Backend connection failures.
- Authentication expiry.
- Failed request submission.
- Duplicate requests.
- Pending approvals.
- Successful acceptance.
- Declined requests.
- Missing profile information.
- Retry and refresh.

Do not display "No directory available" when the actual problem is an API or authentication failure.

Distinguish a genuinely empty directory from a failed request.

Use pull-to-refresh or a simple refresh mechanism for updating connection statuses.

Real-time WebSockets and push notifications are not required for the MVP.

Ensure all user-facing labels, statuses, errors and actions are translated into Marathi, Hindi and English.

## 12. Implementation checkpoints

Implement in this order.

### NET-01: Directory and seed data

- Verify existing Network APIs.
- Add missing mentor and supplier seed data.
- Ensure directory loading works.
- Implement search, filtering and profile viewing.
- Test authentication and API responses.

### NET-02: Connection requests

- Implement or repair persistent connection requests.
- Implement valid state transitions.
- Connect founder request buttons to the backend.
- Implement incoming and outgoing request views.
- Test authorization and duplicate prevention.

### NET-03: Mentor and supplier dashboards

- Implement role-specific profile management.
- Display incoming founder requests.
- Implement acceptance and rejection.
- Verify cross-account state synchronization.

### NET-04: WhatsApp handoff

- Enable contact access only after mutual consent.
- Implement safe WhatsApp deep links.
- Test accepted, pending, declined and disconnected states.

### NET-05: Personalized matchmaking

- Integrate the existing founder profile.
- Implement deterministic candidate ranking.
- Add Gemini-assisted match explanations.
- Handle incomplete profiles and AI provider failures.

### NET-06: Integration and regression testing

- Test the complete founder-to-mentor workflow.
- Test the complete founder-to-supplier workflow.
- Verify all three languages.
- Verify account isolation and persistence.
- Verify that existing authentication and Co-Founder functionality remain unaffected.

Complete one checkpoint at a time.

After each checkpoint, stop and provide a concise implementation summary and physical-device testing instructions.

Do not proceed automatically until I confirm the checkpoint works.

## 13. Final acceptance criteria

The Network module is complete only when:

- A newly registered founder can browse a populated directory.
- Search and filters work.
- Existing founders receive relevant personalized recommendations.
- Recommendations reference actual database profiles.
- Founders can send connection requests.
- Mentors and suppliers receive those requests through their own accounts.
- Accepting or declining updates the status for both users.
- WhatsApp access is unavailable before acceptance.
- Accepted connections enable a safe WhatsApp handoff.
- Connections persist after restarting the application.
- Users cannot access another account's private information.
- All three languages work.
- Existing application features continue working.
- No hardcoded connection success or fake API responses are used.

Do not mark physical-device tests as passed unless I confirm them.

## 14. Reporting requirements

Keep reports concise.

After each checkpoint, provide:

1. What was implemented.
2. Files changed.
3. Any database or environment changes.
4. Actual test results.
5. Exact steps for me to test on my phone.
6. Known remaining issues.

Do not generate lengthy architecture documents or repeatedly audit the entire repository.

Do not implement additional features outside this scope.

Start with NET-01 only. Stop after completing it and wait for my verification.