# Viva notes: the five team features (sections 17 to 21)

Five likely questions, with short answers in plain words.

**1. How do you check the GitHub webhook, and why use the raw body and `timingSafeEqual`?**
GitHub signs the exact bytes it sends with our shared secret (HMAC-SHA256) and puts the result in `X-Hub-Signature-256`. We compute the same HMAC and compare. It must be the raw body: if Express parses the JSON first and we stringify it again, the bytes can differ (spacing, key order) and a real request would fail. We compare with `crypto.timingSafeEqual` because a normal `===` stops at the first wrong character, and the response time could leak how much of a guess was right. A wrong or missing signature gets 401.

**2. Why is the share token random and 192 bits, and why does the public view show only initials?**
The link is the only protection, so it must not be guessable. 192 random bits (24 bytes from `crypto.randomBytes`) cannot be brute-forced, and unlike an id it carries no information. The public endpoint is also rate limited (429) and the owner can switch it off, which deletes the token. The view shows initials, not names or emails, because anyone with the link, or a photo of the QR code, can read it. Sharing a board should not give away who is on the team.

**3. Where does voice input run, and what if the browser does not support it?**
The Web Speech API runs in the browser. The audio never reaches our server; we only get text, which goes through the same quick add parser as typed text. It works in Chrome and Edge only (Firefox and most Safari versions lack it). When the API is missing the microphone button is hidden and typing works as before. Chrome's own implementation may send audio to Google for recognition; that is the browser's behaviour, not ours.

**4. The standup state is in memory. What happens on a restart or if the presenter leaves?**
It lives in the Node process, not in the database, because a standup lasts minutes and nobody needs it tomorrow. On a restart (Render redeploys or wakes from sleep) the state is lost and the standup ends; people start a new one. If the presenter disconnects, the state is cleared and others see that the standup ended. The cost is that it would not survive more than one server instance. The fix, if we ever scale out, is to keep the state in Redis, which the app already uses.

**5. How does the workload tab decide that someone is overloaded?**
Fair share is open tasks divided by members. A person is flagged when they have at least 3 open tasks and more than 1.5 times the fair share. The minimum of 3 stops a false alarm on a quiet board (2 tasks against a fair share of 1 looks like double, but means nothing). The 1.5 factor lets normal unevenness pass and still catches the real case. The rebalance only suggests moves; a person confirms each one, and moving a blocked card still shows the dependency warning.
