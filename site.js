// =====================================================================
//  site.js — every word on the flight portfolio lives in this one file.
//  Edit it in any text editor, save, refresh. No build step.
//  - Wrap words in **double stars** to make them bold.
//  - Delete a card/object you do not want; the page adapts.
//  - The picture is the GitHub avatar only (never a face photo).
// =====================================================================
window.FLIGHT_SITE = {
  name: "Oscar Basaula",
  tab: "Osc4rb's Portfolio",            // the browser tab's title on every page
  callsign: "FALCON 29",
  aircraft: "f35",                 // starting jet: "f35" (F-35A) or "f47" (F-47 concept); visitors can switch
  avatar: "https://github.com/osc4rb.png?size=460",
  avatarAlt: "Oscar Basaula",

  door: { fly: "Fly in", read: "Read the CV" },
  hello: "Hi, I'm Oscar",
  tagline: "This island is my portfolio.",
  intro: "Four landmarks hold my work and radio beacons in the sky carry single projects. Fly close and they call you. Short on time? The map opens everything.",
  takeControls: "Take the controls",

  // the four landmarks; section = about | flagships | side | contact
  places: [
    { section: "about",     name: "The Tower",        line: "Who I am and how I work" },
    { section: "flagships", name: "Radar Hill",       line: "Flagship research and systems" },
    { section: "side",      name: "The Antenna Farm", line: "Side projects" },
    { section: "contact",   name: "The Lighthouse",   line: "Get in touch" },
  ],

  patches: [
    { id: "first",  name: "Wheels Up",      text: "Take the controls." },
    { id: "land",   name: "Greaser",        text: "Land back on the runway." },
    { id: "havoc",  name: "Bowling Alley",  text: "Knock over 15 things at the airbase." },
    { id: "tour",   name: "Grand Tour",     text: "Visit all four landmarks." },
    { id: "radio",  name: "All Stations",   text: "Hear every radio beacon." },
    { id: "mach",   name: "Boom",           text: "Go supersonic." },
    { id: "low",    name: "Low Pass",       text: "Under 100 ft above 300 knots." },
    { id: "roll",   name: "Aileron Roll",   text: "Roll a full 360." },
    { id: "night",  name: "Night Currency", text: "Fly 20 seconds at night." },
    { id: "recon",  name: "Recon Photo",    text: "Save a picture in photo mode." },
    { id: "reader", name: "Full Debrief",   text: "Open all four sections." },
  ],

  // pilot information file (top of the Tower section)
  pilot: {
    role: "ECE CADET · DRONES · RF · AUTONOMOUS SYSTEMS",
    lead: "Building **flight-tested drone telemetry**, **RF position-verification research** and **zero-touch automation** from first principles at the U.S. Air Force Academy — Class of 2029.",
    stats: [
      { value: "'29", label: "USAFA Class" },
      { value: "1",   label: "First-author paper in flight" },
      { value: "2",   label: "Tools live for cadets" },
    ],
    highlights: [
      { num: "01.", tag: "RESEARCH", title: "ADS-B Spoof Detection",    text: "Learned RSS radio maps + sparse TDOA on open LocaRDS data. Solo paper, accepted at AICAP 2027." },
      { num: "02.", tag: "FIELD",    title: "NASA ULI Drone Telemetry", text: "Pi Zero boards on the team's drones, logging the autopilot's position, IMU and battery data." },
      { num: "03.", tag: "SHIPPED",  title: "Zero-Touch Cadet Tooling", text: "Falcon Bullets and an automated honors-program matcher, used by real cadets." },
    ],
    skills: ["Python", "MATLAB", "C/C++", "ArduPilot / MAVLink", "Raspberry Pi", "SDR / RF", "scikit-learn", "Supabase", "Power Automate", "Git"],
  },

  about: {
    eyebrow: "ENGINEER PROFILE",
    title: "Background & Philosophy",
    paragraphs: [
      "I am Oscar Basaula — an Electrical & Computer Engineering cadet at the **United States Air Force Academy**, Class of 2029. I arrived with one Python course and no hardware background; within a semester I was the person on a NASA-funded capstone finding the defects nobody else had measured.",
      "My interests sit where **radio, flight and machine learning** overlap: receivers that can tell a real aircraft from a spoofed one, and loggers that time-stamp reality to the millisecond. I would rather build the first ugly version myself and explain every figure than assemble frameworks I do not understand.",
    ],
    quote: "“Publish small, ship real, and carry the hard part yourself — then scale up.”",
    principles: [
      { num: "01", title: "First Principles",   text: "Measure before modeling. Every defect I have found started with a raw log and a plot." },
      { num: "02", title: "Hardware Honesty",   text: "If it has not flown, logged or run on the bench, it is a claim, not a result." },
      { num: "03", title: "Zero-Touch Tooling", text: "Automate the boring loop once, so people get their time back every week." },
    ],
  },

  flagships: {
    eyebrow: "ARCHITECTURAL SHOWCASE",
    title: "Flagship Deployments",
    intro: "Research and systems that run on real data, real aircraft and real users.",
    feature: {
      tag: "● CORE RESEARCH",
      title: "ADS-B Position Verification — RSS Maps + Sparse TDOA",
      text: "A receiver-side spoof detector for air-traffic broadcasts. Per-receiver log-distance and gradient-boosted signal-strength maps are fused with median-referenced TDOA through calibrated p-values, so signal strength still gives a check when fewer than two synchronized receivers hear the aircraft. Evaluated on the public **LocaRDS** crowdsourced dataset.",
      stats: [
        { value: "90%", label: "Simulated far false positions caught, RSS only, 1% FA" },
        { value: "4",   label: "LocaRDS test sets" },
        { value: "8",   label: "Pages, IEEE format" },
      ],
      layersTitle: "DETECTION PIPELINE",
      layers: [
        { tab: "S1: RSS Map", code: "STAGE 01 // RADIO MAP",  title: "Learned Per-Receiver RSS Model", text: "Log-distance path loss plus a gradient-boosted residual model per receiver, trained on honest traffic to predict the signal strength a claimed position should produce.", chips: ["scikit-learn", "Gradient boosting", "Log-distance model"] },
        { tab: "S2: TDOA",    code: "STAGE 02 // TIMING",     title: "Median-Referenced TDOA",         text: "Time-difference-of-arrival residuals taken against a median reference so receiver clock glitches do not poison the test, with no synchronized network required.", chips: ["TDOA", "Robust statistics"] },
        { tab: "S3: Fusion",  code: "STAGE 03 // DECISION",   title: "Calibrated Fisher Fusion",       text: "Per-test p-values are calibrated empirically on honest traffic, then combined with Fisher's method so the false-alarm budget actually holds in practice.", chips: ["Fisher's method", "Empirical calibration"] },
        { tab: "S4: Eval",    code: "STAGE 04 // EVALUATION", title: "Spoof Injection Benchmark",      text: "Synthetic spoofs at 100–400 km offsets plus range-preserving attacks, scored at a fixed 1% false-alarm rate across the LocaRDS test sets.", chips: ["LocaRDS", "OpenSky"] },
      ],
    },
    cards: [
      { tag: "FIELD // AEROSPACE", title: "NASA ULI — Drone Flight-Data Logger",
        text: "Raspberry Pi Zero 2 W boards on the drones of a NASA University Leadership Initiative project, logging the autopilot's position, IMU and battery data and two battery temperatures for energy-use models.",
        bullets: ["ArduPilot / MAVLink telemetry over serial", "Delta wing, quadcopter and hexacopter", "Timestamp target of 10 ms"],
        chips: ["Raspberry Pi", "ArduPilot", "Python"] },
      { tag: "SHIPPED // CADET TOOLING", title: "Falcon Bullets — Accomplishment Tracker",
        text: "A private accomplishment log for cadets that sorts bullets into the rated areas of the performance form, so writing evaluations takes minutes instead of a weekend.",
        bullets: ["Single-file web app on GitHub Pages", "Supabase auth with row-level security", "Academy-email-only signup"],
        chips: ["JavaScript", "Supabase", "GitHub Pages"], href: "https://osc4rb.github.io/squad-tools/bullets/" },
      { tag: "AUTOMATION // ZERO-TOUCH", title: "Honors Coaching Matcher",
        text: "Scheduled matcher that pairs upper-class coaches with underclass coachees from a form response sheet, then opens the group chats automatically. The owner's only job: share the link.",
        bullets: ["Office Scripts + Power Automate", "Weighted matching with per-coach caps", "Runs once on match day and stamps the sheet"],
        chips: ["TypeScript", "Power Automate", "Teams"], href: "https://github.com/osc4rb/martinson-coaching-match" },
    ],
  },

  // the classic flight's fourth landmark: the side projects, their words taken from world.hangar.things
  side: { title: "Side projects", things: [ "sync", "memory", "simba" ] },

  // the home page = the résumé (also ?plain=1). Structure after husam.world/facts, dates set like henrp's portfolio.
  // Each item: when, lead (bold start), text, optional href. { sub: "..." } starts a small sub-heading.
  // Built from the 1 Nov 2026 résumé. Contact details beyond the email stay off this page.
  home: {
    lede: "Electrical & Computer Engineering cadet at the **U.S. Air Force Academy**, Class of 2029, minor in Chinese. I build drone telemetry, RF security research and tools other cadets use every week.",
    play: "Fly in",
    playNote: "the same résumé as a small 3D world",
    // the front (v7, after husam.world's front): the name, this one line, two buttons, contact at the foot
    line: "Class of 2029 Cadet at the United States Air Force Academy",
    study: "Major in Electrical and Computer Engineering · Minor in Chinese",
  // the CV opens with education (home/front.js); its own block so the world's five people keep home.sections[0..4]
  education: { id: "education", title: "Education", school: "United States Air Force Academy", place: "Colorado Springs, Colorado", when: "2025–2029",
    lines: [ [ "Major", "Electrical and Computer Engineering, B.S." ], [ "Minor", "Chinese" ] ] },
    enter: "Fly in",
    read: "Read the CV",
    // short names for the contact links, by site
    linkNames: { "github.com": "GitHub", "instagram.com": "Instagram", "linkedin.com": "LinkedIn" },
    pdf: "Save as PDF",
    copyEmail: "Copy email",
    copy: "Copy",
    filter: "Filter",
    filterHint: "drones, 2026, NASA…",
    empty: "Nothing on the page matches that.",
    clear: "Clear the filter",
    copied: "Copied",
    // the tabs at the top right; each scrolls to its part of the page (#cv, #projects, #contact)
    tabs: { fly: "Fly in", cv: "CV", projects: "Projects", contact: "Contact" },
    // the link under a CV item that has a room: it opens the island inside that room (world/?go=<id>)
    visit: { room: "Visit my room", lab: "Visit the RF lab", garage: "Visit the garage", mission: "Visit mission control", studio: "Visit the studio", bullets: "Visit Falcon Bullets", matcher: "Visit the matcher", cs37: "Visit the ready room", hangar: "Visit the hangar" },
    // each project: tag, title, text, optional chips and href
    projects: [
      { tag: "Solo paper · accepted, AICAP 2027", title: "ADS-B position verification", page: "adsb", text: "Checks reported aircraft positions with learned signal-strength maps and sparse arrival-time differences (TDOA). Signal strength alone catches 90% of simulated false positions 100–400 km away at a 1% false-alarm rate, on the public LocaRDS recordings.", chips: [ "Python", "scikit-learn", "TDOA" ] },
      { tag: "NASA ULI · Task 1B", title: "Drone flight-data logger", page: "logger", text: "Raspberry Pi Zero boards wired into the drones' autopilots, a MAVLink radio link to the ground, and checks on the recorded logs, for NASA's electric-aircraft energy models.", chips: [ "Raspberry Pi", "MAVLink", "Python" ] },
      { tag: "Shipped", title: "Falcon Bullets", page: "bullets", text: "An accomplishment log for cadets that sorts bullets into the rated areas of the performance form and fills the form.", chips: [ "JavaScript", "Supabase" ], href: "https://osc4rb.github.io/squad-tools/bullets/" },
      { tag: "Shipped", title: "Honors coaching matcher", page: "matcher", text: "Pairs upper-class coaches with underclass cadets from a form, 146 sign-ups so far, then creates the Teams group chats.", chips: [ "TypeScript", "Power Automate" ], href: "https://github.com/osc4rb/martinson-coaching-match" },
      { tag: "In use", title: "CS-37 squadron site", page: "cs37", text: "One site for my squadron's 100+ cadets: the staff-summary builder, the strat scorer and Falcon Bullets.", href: "https://osc4rb.github.io/squad-tools/" },
      { tag: "This site", title: "The island", page: "island", text: "This résumé as a 3D island you can walk, drive and fly around: a timed flight course, a lap leaderboard, and a jet, hangar and project rooms I modelled in Blender.", chips: [ "three.js", "Rapier", "Blender" ], href: "world/index.html" },
    ],
    // the project pages (projects/<page>.html, drawn by home/case.js): page = the `page` of a home.projects item.
    // problem; did = the list; result (optional); figure = { img, w, h, alt, caption } or { table: [ [check, found], ... ] };
    // limits = what does not work yet; links = [ label, href ]
    caseWords: { problem: "Problem", did: "What I did", result: "Result", limits: "What doesn’t work yet", back: "Projects", next: "Next", more: "Read more", open: "Open it" },
    cases: {
      adsb: {
        problem: "Aircraft broadcast their GPS position over ADS-B with no authentication, so a receiver accepts a false position as readily as a true one. The strongest check compares arrival times at receivers with GPS-synchronized clocks. In the public LocaRDS recordings I tested on, 83% of position reports reach fewer than two such receivers, so that check can’t run.",
        did: [
          "Trained a signal-strength map for each receiver on 10.8 million receptions: a path-loss line plus a gradient-boosted correction for its antenna and terrain.",
          "Compared the strength each receiver measured with what its map predicts at the reported position, and added arrival times wherever two or more synchronized receivers heard the message.",
          "Calibrated both checks on real flights before combining them with Fisher’s method. The standard chi-square version fails on this data: rare timing glitches on real aircraft use up the false alarms.",
          "Used eight one-hour recordings from different days: three for training, one for tuning and four for testing.",
          "Simulated the false positions: real messages with only the reported latitude and longitude moved, and the recorded signal strengths and times kept." ],
        result: "With no synchronized receiver and a 1% false-alarm rate, the learned maps catch 90% of simulated false positions 100–400 km away. In the mix of traffic a deployed system would see, signal strength alone catches 68% of the far ones and the combined check 69%.",
        figure: { rows: [
            { check: "100–400 km", text: "90% caught with the learned map, 84% with the path-loss line alone" },
            { check: "50 km", text: "18% and 6%" },
            { check: "20 km", text: "5% and 1%" } ],
          caption: "How far the position was moved, and the share caught by signal strength alone, with 1% false alarms. Four test days. All false positions are simulated. Numbers from the paper." },
        limits: [
          "Signal strength can’t see small moves: below about 20 km it is no better than chance. Those still need synchronized receivers.",
          "A 1% rate per message is 44 alerts per aircraft-hour. Alerting only on 5 flagged messages in 30 seconds cuts that to 1.5, and then catches 70% of the far false tracks.",
          "An attacker who knows the maps can pick a 5 km move that gets past the combined check 80% of the time with two synchronized receivers.",
          "No false message was transmitted. The data is one region, Central Europe, and eight hours." ],
        links: [ [ "LocaRDS data", "https://zenodo.org/records/4739276" ] ] },
      logger: {
        problem: "NASA’s electric-aircraft project needs flight data to model how much electricity electric aircraft will use, data that doesn’t exist yet. The drones’ recorded logs have to be right first.",
        did: [
          "Wired Raspberry Pi Zero boards to the Pixhawk autopilots on the team’s delta wing, quadcopter and hexacopter.",
          "Wrote a script that rebuilds a Pi in one command.",
          "Set up the MAVLink and Microhard radio links that send data to the ground.",
          "Reviewed the logs of two April 2026 quadcopter flights and wrote a log checker that flags missing, empty and out-of-range columns.",
          "Wrote the setup and install guides, the flight-logger reference and the ground-station guide." ],
        figure: { table: "garage", caption: "What the review of the two flights, 8 April 2026, found." },
        limits: [
          "A bench test and a multimeter check of the battery board are planned." ],
        links: [] },
      bullets: {
        problem: "Cadets are rated on a performance form in four areas. Each accomplishment has to be written as a short bullet and filed in the right one.",
        did: [
          "Built a log that takes the action, the impact and the result, joins them into one bullet and counts its length against a limit the cadet sets.",
          "Filed every bullet under one of the four areas, which the cadet picks, with search.",
          "Filled the real form in the browser and matched the text layout to Acrobat’s.",
          "Put each cadet’s log behind their own sign-in, with an Academy email." ],
        figure: { img: "../world/sites/img/bullets.jpg", w: 800, h: 506, alt: "Falcon Bullets: the form for a new bullet on the left, with fields for area, short name, action, impact and result; an empty log on the right.", caption: "The log, before the first entry." },
        limits: [
          "There is no password reset in the app yet.",
          "Sign-up asks for an Academy email, so there is no public demo." ],
        links: [ [ "Falcon Bullets", "https://osc4rb.github.io/squad-tools/bullets/" ], [ "Code", "https://github.com/osc4rb/squad-tools" ] ] },
      matcher: {
        problem: "The Martinson Honors Program pairs upper-class coaches with underclass cadets. Matching by hand means reading every coach’s answers against every cadet’s.",
        did: [
          "Scored each coach and cadet by how much their form answers overlap. Coaching focus, major and research count most.",
          "Used the Hungarian algorithm to find the pairing with the highest total for the whole group. Every coach gets one cadet before anyone gets two.",
          "Built a Power Automate flow that opens one Teams group chat per coach and posts the introduction. Nothing is sent until the pairs are reviewed.",
          "Checked the pairing step against every possible pairing on 200 random groups of six; it found the best one every time." ],
        figure: { img: "../world/sites/img/matcher.jpg", w: 800, h: 506, alt: "The matcher page: a button to open the form responses, which classes coach and which are coached, the introduction message, and counts of coaches and coachees.", caption: "The matcher on its built-in sample data. The cadets in it are made up." },
        limits: [
          "Teams adds the account that runs the flow to every chat, and the standard connector can’t remove it.",
          "It hasn’t been tested with several hundred sign-ups." ],
        links: [ [ "Matcher", "https://osc4rb.github.io/martinson-coaching-match/" ], [ "Code", "https://github.com/osc4rb/martinson-coaching-match" ] ] },
      cs37: {
        problem: "A staff summary sheet is an Air Force PDF with up to ten routing lines and a five-part summary in set wording. The squadron also ranks cadets on their accomplishment bullets, and had no common scale for it.",
        did: [
          "Built a staff-summary builder that asks for the details, writes the summary in the squadron’s wording and fills the real PDF. The original form is left unchanged; the filled values are added at the end of the file.",
          "Built a strat scorer: three factual questions per bullet, and a board to compare a flight or the staff.",
          "Kept both in the browser. No sheet or score is uploaded.",
          "Put them and Falcon Bullets behind one sign-in." ],
        figure: { img: "../world/sites/img/cs37.jpg", w: 440, h: 462, alt: "The staff-summary builder: a button to choose the blank form, then fields for name, class, squadron, phone, dates and subject.", caption: "The staff-summary builder." },
        limits: [
          "Signing a filled sheet with a CAC, the military ID card, is untested.",
          "The strat scale hasn’t been tried on real bullets." ],
        links: [ [ "CS-37 site", "https://osc4rb.github.io/squad-tools/" ], [ "Code", "https://github.com/osc4rb/squad-tools" ] ] },
      island: {
        problem: "I wanted the résumé as a place to walk, drive and fly around that opens in a browser with nothing to install.",
        did: [
          "Built it on an open-source three.js world engine and its art, with Rapier for the physics.",
          "Modelled the jet, the hangar and the project rooms in Blender.",
          "Wrote the jet’s flight and landing, the walker and the chase camera.",
          "Built a timed flight course for the jet, placed the engine’s truck circuit on the island, and added a shared lap leaderboard." ],
        figure: { img: "../assets/og-cover.jpg", w: 1200, h: 630, alt: "The start hangar from above on a dark grid: the jet, the truck, the robot, the desk with the résumé on its screen, and an office upstairs.", caption: "The start hangar, rendered in the world on 30 November 2026." },
        limits: [ "The first visit downloads about 10 MB.",
          "It needs a recent browser. I tested it with WebGPU." ],
        links: [ [ "Fly in", "../world/index.html?start=1" ], [ "Code", "https://github.com/osc4rb/flight-portfolio" ] ] },
    },
    sections: [
      { id: "research", room: "room", title: "Research", say: ["Right now: flight data for NASA's electric-aircraft project, from a Pi Zero wired into the drone.", "His solo ADS-B paper was accepted at AICAP 2027. It flags spoofed aircraft from signal strength alone.", "He works under Dr. Stan Baek on that NASA project.", "He helps build the team's delta-wing drone and wires Pi Zeros into it, the quadcopter and the hexacopter.", "The only sophomore on that team, with five seniors and two juniors."],
        heard: { crash: ["I saw that jet come down. Someone should check the flight log."], boom: ["Was that a crate? I'm logging it."], truck: ["You drove here? It's a small island."] },
        items: [
        { when: "2026–now", lead: "NASA University Leadership Initiative, Task 1B.", room: "garage", text: "ECE 499 under Dr. Stan Baek, on a $200K+ NASA project with other universities: collecting the flight data needed to model how much electricity electric aircraft will use, data that doesn't exist yet. I help build the team's fixed delta-wing drone and connect Raspberry Pi Zero boards to it and to the quadcopter and hexacopter: the Pi wired to the Pixhawk autopilot, support for the battery temperature sensors, and a script that rebuilds a Pi in one command. I set up the MAVLink and Microhard radio links that send data to the ground, check that the recorded data is accurate (a review of the April test-flight logs and a log checker), and write the team's technical documentation: the Pi setup and install guides, the flight-logger reference and the ground-station guide. The team's only sophomore, alongside five seniors and two juniors." },
        { when: "2026", lead: "ADS-B position verification, solo paper.", room: "lab", text: "Accepted at AICAP 2027, Singapore, January 2027. ADS-B positions are mostly checked by ground receivers, many of them homemade, with little true verification. I built a path-loss model with a gradient-boosting correction that predicts the signal strength a receiver should see, then combined the signal-strength check with the arrival-time check using Fisher's method, each calibrated on real flights from eight days of the open LocaRDS data. The learned signal maps detect 90% of simulated false positions 100–400 km away, at a 1% false-alarm rate." },
        { when: "2026", lead: "National Collegiate Research Conference 2027, Harvard.", room: "room", text: "Accepted: \u201cPermitless Carry Laws and Firearm Mortality in the United States\u201d, revised UNLV poster." },
        { when: "2026", lead: "National Conference on Undergraduate Research 2027, Grand Rapids.", room: "lab", text: "The ADS-B paper submitted as a poster for April 2027. Decision expected January 2027." },
        { when: "2026", lead: "Western Regional Honors Conference, UNLV.", room: "room", text: "Selected with my team to present a quasi-experimental study of permitless carry laws and U.S. firearm mortality. I learned the team's statistical methods, did much of the work on the poster, and presented and defended the findings at the conference." },
        { sub: "Before the Academy" },
        { when: "2024", lead: "Journal of Student Research.", text: "Published in volume 13, issue 2 (May 2024). I reviewed how hydrocephalus and cranial nerve dysfunction are diagnosed and treated, analysed what hydrocephalus costs worldwide, and drew new connections between the two. Mentored by Dr. Prahlad Parajuli of Wayne State University's neurosurgery department. Also listed on ResearchGate and SciSpace.", href: "https://doi.org/10.47611/jsrhs.v13i2.6746" },
      ] },
      { id: "building", title: "Building", say: ["Falcon Bullets turns a cadet's year into rated bullets in minutes.", "The coaching matcher pairs cadets, then creates the Teams group chats.", "Evaluations in minutes instead of a weekend. That's the whole pitch.", "The CS-37 site: the staff-summary builder, the strat scorer and Falcon Bullets.", "He built this island too. Try the race: there's a lap leaderboard."],
        heard: { crash: ["That jet crash? I'd file it as a bug report."], boom: ["Crates again. Someone should build a tool for that."], truck: ["Nice driving. Mind the fence."] },
        items: [
        { when: "2026–now", lead: "Falcon Bullets.", text: "An accomplishment log for cadets that sorts bullets into the rated areas of the performance form and fills the form.", href: "https://osc4rb.github.io/squad-tools/bullets/" },
        { when: "2026", lead: "Honors coaching matcher.", text: "Pairs upper-class coaches with underclass cadets from a form, 146 sign-ups so far, then creates the Teams group chats.", href: "https://github.com/osc4rb/martinson-coaching-match" },
        { when: "2026–now", lead: "CS-37 squadron site.", text: "One site for my squadron's 100+ cadets: the staff-summary builder, the strat scorer and Falcon Bullets.", href: "https://osc4rb.github.io/squad-tools/" },
        { when: "2026–now", lead: "This site.", room: "studio", text: "The résumé you're reading, plus a 3D island of it you can walk, drive and fly around. I modelled the jet, hangar and project rooms in Blender; the world also has a timed flight course with a lap leaderboard, and the résumé on a computer inside it.", href: "world/index.html" },
      ] },
      { id: "leadership", room: "room", title: "Leadership", say: ["Class of 2029 representative on the Martinson honors council.", "He mentors a Class of 2030 cadet and co-writes the squadron newsletter.", "He represents a class of about 80 on the honors council.", "Study nights and socials for the honors program: he plans those too.", "He co-writes the Skyraider Scoop for 100+ cadets in his squadron."],
        heard: { crash: ["Everyone walk away from that jet? Good."], boom: ["That's going in the newsletter."], truck: ["Park it straight, please."] },
        items: [
        { when: "2026–now", lead: "Class of 2029 Representative, Martinson Cadet Leadership.", room: "room", text: "Represent my class of 80+ on the Martinson Honors Program council and link it to the council's leadership; plan study nights and class socials. Built the program's coach matching: 146 sign-ups so far, pairing the Class of 2027 with 2029 and 2028 with 2030, so advice on scholarships and graduate programs passes down two years." },
        { when: "2026–now", lead: "Cadet Supervisor, Cadet Squadron 37.", room: "room", text: "Mentor and supervise a Class of 2030 cadet through their freshman year and their adjustment to Academy life. Hosted an Arnold Air Society cadet and a Falcon Visitation Experience visitor for a weekend each." },
        { when: "2026–now", lead: "Skyraider Scoop, Cadet Squadron 37.", room: "room", text: "Write and publish the bimonthly squadron newsletter for 100+ cadets with two others: current events and squadron news." },
        { when: "2026–now", lead: "Public Affairs Officer, USAFA Forensics.", room: "room", text: "Run the team's media, photography, achievements, alumni tracking and gear. Designed the team's merch and got the quotes from suppliers." },
      ] },
      { id: "honors", room: "room", title: "Honors", say: ["Dean's List both semesters, and national champions with USAFA Forensics.", "Before the Academy: an NROTC national scholarship, AIME, and USABO national top 50.", "The Astronaut Scholarship Foundation: advanced to the endorsement stage.", "Second place, novice, at the Loyola Invitational, in his first year on the circuit.", "Coca-Cola Scholars semifinalist: one of 1,336 from more than 105,000."],
        heard: { crash: ["No medal for that landing."], boom: ["Loud. Still not a podium finish."], truck: ["No trophies for parking, sorry."] },
        items: [
        { when: "2026–now", lead: "Martinson Honors Program Scholar, U.S. Air Force Academy.", room: "room", text: "Selected by invitation and application after the first semester: one of about 80 from the 1,112 cadets of the Class of 2029. Discussion-based Scholars sections in place of core courses, interdisciplinary research, colloquia with outside experts, and program funding for research, travel and outside programs." },
        { when: "2026", lead: "Outstanding Group 4 C3C.", room: "room", text: "Top third-class cadet (sophomore) in Cadet Group 4, chosen by the Group 4 board for contributions to my squadron and the group." },
        { when: "2025–26", lead: "Dean's List.", room: "room", text: "Fall 2025 and Spring 2026." },
        { when: "2026", lead: "Astronaut Scholarship Foundation.", room: "mission", text: "Advanced to the endorsement stage." },
        { when: "2025–26", lead: "YODL National Champions.", room: "room", text: "Scored points for USAFA Forensics, first overall and first in points for 2025–26 on the Yaatly Online Debate League, the largest national college circuit for British Parliamentary debate." },
        { when: "2026", lead: "Second place, novice, Loyola Invitational.", room: "room", text: "Individual placing in my first year on the national circuit, British Parliamentary with a partner." },
        { sub: "Before the Academy" },
        { when: "2025", lead: "Marine Option NROTC four-year national scholarship.", room: "room", text: "Full tuition, fees, books and a monthly stipend, about $180,000 at the school of my choice. Selected through Marine Corps screening (academic, physical, essays) and a national board." },
        { when: "2025", lead: "AIME qualifier.", room: "room", text: "Top 5% on the AMC 12." },
        { when: "2024", lead: "Coca-Cola Scholars semifinalist.", room: "room", text: "One of 1,336 from more than 105,000 applicants." },
        { when: "2024", lead: "National Merit Commended Scholar.", room: "room", text: "Top 2–3% of about 1.5 million PSAT/NMSQT takers." },
        { when: "2024", lead: "USA Biology Olympiad, national top 50.", room: "room", text: "Of about 12,000 competitors, on the open and semifinal exams." },
      ] },
      { id: "life", room: "room", title: "Outside the classroom", say: ["British Parliamentary debate on the national circuit, and tutoring for the Wing.", "A decade of classical piano under Dr. Andreas Werz. Guitar now too.", "Summer 2026: the Space Force's Azimuth program and special-operations field training.", "Wing Tutor: Computer Science 110, ECE and Law 220.", "Azimuth ended with finding satellites on the Academy's telescopes.", "Every week: an interfaith group on AI, money, emotions and power."],
        heard: { crash: ["Walked away from a jet crash. Field training would call that a non-assisted recovery."], boom: ["Electronic warfare was louder. Barely."], truck: ["Field training taught him to walk. You drove."] },
        items: [
        { when: "2025–now", lead: "USAFA Forensics.", room: "room", text: "The Academy's nationally competitive speech and debate team. British Parliamentary debate at tournaments across the country." },
        { when: "2026–now", lead: "Wing Tutor.", room: "room", text: "On the Wing roster for Computer Science 110, ECE, Law 220 and behavioral sciences: sessions before graded reviews, and a point of contact for questions." },
        { when: "2026", lead: "Cadet Warfighter Advanced Course.", room: "room", text: "Field training under instructors from the Green Berets, MARSOC, Rangers, Airborne, SEALs, AFSOC and SERE: weapons handling, reconnaissance and tracking, ending in a five-day field exercise on limited resources with a non-assisted recovery." },
        { when: "2026", lead: "Azimuth.", room: "mission", text: "The Space Force program: base visits, industry visits, a space-domain-awareness physics elective that ended with finding satellites and star clusters on the Academy's one-meter and half-meter telescopes, and Apollo Dagger, the closing exercise in electronic warfare, orbital warfare and missile warning, including classified briefings." },
        { when: "2014–now", lead: "Music.", room: "room", text: "Piano for as long as I can remember: a decade of classical study and competition under Dr. Andreas Werz, artistic director of Fresno State's Philip Lorenz International Keyboard Concerts. Now piano and guitar on my own." },
        { when: "2025–now", lead: "Discovery of South Asia.", room: "room", text: "South Asian and Hindu cultural and festival events, and most of the weekly Hindu services at the Academy." },
        { when: "2026–now", lead: "One Light Many Flames.", room: "room", text: "A weekly interfaith group comparing religious and philosophical views on questions such as AI, money, emotions and power." },
      ] },
    ],
  },

  // the 3D world's quests: messages from Oscar in the corner of the screen, one step at a time. Each step ends when
  // its `goal` achievement unlocks (the ids are in world/game/Achievements.js). `away`: the first step's line when you
  // start away from the jet (?go=, #from-).
  world: {
    // the achievements (world/game/Achievements.js): id → [ title, how ]; readAll is the toast once all five people are read
    goals: {
      takeoff: [ "Wheels up", "Take off in the jet" ], lap: [ "Full lap", "Fly a whole lap of the gates" ],
      fast: [ "Under 30 s", "Fly a lap in under 30 seconds" ], lapPro: [ "Under 20 s", "Fly a lap in under 20 seconds" ],
      lapRecord: [ "Breaking the limits", "Fly a lap in under 17 seconds" ],
      carPro: [ "Under 24 s, truck", "Drive a truck lap in under 24 seconds" ],
      carRecord: [ "Breaking the limits, truck", "Drive a truck lap in under 20 seconds" ], tunnel: [ "Through the mountain", "Fly the tunnel" ],
      arches: [ "Threading", "Fly through all three arches" ], near: [ "Close call", "Pass within a few metres of rock" ],
      land: [ "Greaser", "Land back on the runway" ], splash: [ "Splashdown", "Land the jet gently on the sea" ],
      computer: [ "Screen in a screen", "Read the résumé at the desk" ], room: [ "House call", "Go into the cabin" ],
      mail: [ "Mail call", "Open the mailbox" ], explorer: [ "Explorer", "Visit every stop on the road" ],
      glide: [ "Soft landing", "Glide down after bailing out" ], people: [ "Met everyone", "Read all five people's pages" ],
      tokens: [ "All 24", "Find all 24 tokens" ], final: [ "The last token", "Find the token that shows after the 24th" ],
      letters: [ "Bowled over", "Knock over a letter of the name" ], crates: [ "Kaboom", "Set off an explosive crate" ],
      podium: [ "Podium", "Land and stop after a lap" ], blimp: [ "Hello up there", "Fly close to the blimp" ],
      secret: [ "Crowned", "Find the secret ring" ], flip: [ "Stunt driver", "Flip the truck" ],
      treasure: [ "Arr!", "Find the pirate chest hidden in the bushes" ], honk: [ "Beep beep", "Honk the truck horn (H)" ],
      boom10: [ "Pyro", "Set off 10 explosions" ], boom50: [ "Demolition crew", "Set off 50 explosions" ],
      boom100: [ "Walking disaster", "Set off 100 explosions" ],
      zapFoot: [ "Grounded", "Get struck by lightning on foot" ], zapTruck: [ "Jump start", "Get struck by lightning in the truck" ],
      zapJet: [ "Static discharge", "Get struck by lightning in the jet" ] },
    // a hidden achievement's title in the list until it is found
    hidden: "Hidden",
    readAll: "You read the whole résumé.",
    // T on foot (world/game/Summon.js)
    summon: { near: "Truck nearby", far: "Truck on its way", blocked: "No room here" },
    // T or the Truck button (world/game/TruckCall.js): the truck drives itself to you along the road
    truck: { call: "Truck", callTitle: "Call the truck (T)", calling: "Truck on its way" },
    // after 30 minutes of play, once per visit (world/game/Application.js): the screen goes black and white and this form comes
    // up; badge and badgeHow are its achievement
    application: { form: "Form OB-12", rev: "Rev. 12/2026", title: "Application for employment", place: "Oscar's island",
      fields: { name: "Name", years: "Years spent on this island", date: "Date", reason: "Reason for still being here", signature: "Signature" },
      submit: "Submit application", back: "Return to island", stamp: "Hired", note: "Go outside.",
      badge: "Overstayed", badgeHow: "Stay on the island long enough" },
    // the opening disc (world/game/Reveal.js): the label beside it
    intro: { start: "Click to start", tap: "Tap to start", sound: "Sound" },
    // the tabs at the screen's edges (world/game/Hud.js): Back (to the home page) on the left; Menu (O: the controls,
    // the achievements, sound) and the map on the right; the résumé panel's links; the desk's way back
    nav: { back: "Back", backTitle: "Back to the home page", map: "Map", mapTitle: "Map of the island (M)",
      menu: "Menu", menuTitle: "Menu (O)", controls: "Controls", achievements: "Achievements", achievement: "Achievement",
      sound: "Sound", soundTitle: "Sound (N)", on: "On", off: "Off", close: "Close", world: "World",
      onPage: "Open on the résumé page", panelBack: "Back to the island", deskBack: "Back to the island", gate: "Gate", best: "Best" },
    // the Menu's Weather page (world/game/Weather.js): the time of day, the weather, and a place to take both from
    weather: { tab: "Weather", place: "City", time: "Time of day", weather: "Weather",
      times: { auto: "Auto", day: "Day", dusk: "Dusk", night: "Night" },
      kinds: { auto: "Auto", clear: "Clear", cloud: "Cloud", fog: "Fog", rain: "Rain", storm: "Storm", snow: "Snow" },
      city: "Sync weather to any city or town", synced: "Synced", set: "Set", clear: "Remove city", none: "Not found", busy: "Searching…",
      // Open-Meteo's terms (CC BY 4.0): a credit linked to open-meteo.com beside the weather
      credit: "Weather data by Open-Meteo.com", creditUrl: "https://open-meteo.com/" },
    // the help at the top of Oscar's thread (world/game/Quests.js), opened from his name tab: [place or thing, what a
    // visitor finds or does there]. cue: the bubble beside the tab until the thread is first opened
    guide: { cue: "Info here",
      groups: [
        { title: "Places", rows: [
          [ "Start hangar", "You start in its office. The truck, the jet and the computer with the résumé are downstairs." ],
          [ "Hangar · Exit 1", "Posters of past and side projects. Walk up to one and press E." ],
          [ "Garage · Exit 2", "The NASA drone work and its flight-data logger." ],
          [ "RF lab · Exit 3", "The ADS-B research." ],
          [ "Mission control · Exit 4", "Space programs and training." ],
          [ "CS-37, Bullets, Matcher · Exits 5–6", "Tools built for the cadet squadron, each open to use." ],
          [ "Studio · Exit 7", "How this island was made." ],
          [ "My room · Exit 9", "Projects, papers, honors and life outside class." ],
          [ "The five people", "Stops along the road, each with one part of the résumé." ],
          [ "Mailbox", "Send a message." ],
          [ "Blimp", "Fly close for the links." ] ] },
        { title: "Things to do", rows: [
          [ "Jet race", "Fly through the yellow ring over the runway, then the gates. Fastest laps go on a board." ],
          [ "Truck race", "The track inside the road loop, in the truck only." ],
          [ "Tokens", "24 gold tokens round the island. Walk, drive or fly into them." ],
          [ "Achievements", "Listed in the Menu." ],
          [ "Map · M", "Pick a place to go there." ] ] } ] },
    // the Menu's Controls page (world/game/Hud.js): [key, what it does]; keys joined by " / " show as separate caps
    help: {
      groups: [
        { title: "On foot and driving", keys: [ [ "W / A / S / D", "Move or drive" ], [ "Shift", "Run or boost" ], [ "Space", "Jump" ],
          [ "E", "Get in or out, talk, go in" ], [ "R", "Respawn" ], [ "H", "Honk" ], [ "T", "Call the truck" ], [ "J", "Call the jet" ],
          [ "M", "Map" ], [ "N", "Sound" ], [ "Wheel", "Zoom" ], [ "Drag", "Look around" ], [ "Click", "Walk to a person, the truck or the jet" ] ] },
        { title: "In the jet", keys: [ [ "W", "Roll and pull up" ], [ "S", "Push down" ], [ "A / D", "Bank" ], [ "Shift", "Afterburner" ],
          [ "B", "Brake" ], [ "L", "Land at a place" ], [ "E", "Bail out" ] ] },
        { title: "On the rope", keys: [ [ "E", "Let go" ], [ "C", "Climb in" ] ] },
      ],
      touch: [ [ "Drag", "The ring under you moves or drives" ], [ "E", "Get in or out, talk, go in" ] ],
    },
    // the map (world/game/Map.js): click a place to go there
    map: { title: "The island", hint: "", flying: "Land first, then pick a place to go.", close: "Close", you: "You", go: "Go", road: "The road", drive: "Drive there" },
    // the signposts where the paths meet (world/game/Stage.js setSigns): names that differ from the door labels and the
    // people's section titles
    signs: { square: "Square", life: "Outside" },
    // the road's stops (world/game/Stops.js): the exit sign's tab ("Exit 3", the last one's own), its button for a door,
    // a person and the mailbox, and the names of the stops that are not doors (the doors use their names below)
    stops: { exit: "Exit", last: "Last stop", go: "Go in", read: "Read", open: "Open", names: { square: "Square", mailbox: "Mailbox" } },
    // the markers by what you can use, and pins on the map (world/game/InteractivePoints.js, Places.js); the five people use their titles from `home`
    places: { computer: "CV", jet: "Jet", truck: "Truck", circuit: "Race", track: "Track", blimp: "Links", mailbox: "Mail", office: "Door", chest: "Chest" },
    mail: { prompt: "Write to me", title: "Write to me", copy: "Copy", copied: "Copied", close: "Close" },
    // the race (world/game/Course.js, Leaderboard.js). leaderboard: the Supabase project URL and its public anon key;
    // empty = times stay on each visitor's device
    // start: the strip's label during the start lights; started, missed: toasts; lap, best, newBest: the finish toast
    race: { board: "Fastest laps", yourLap: "Your lap", name: "Your name", post: "Post", posted: "Posted", close: "Close",
      start: "Start", started: "Lap started", missed: "Missed gate +5 s", restart: "Restart", checkpoint: "Checkpoint", restarted: "Lap restarted",
      names: { long: "10 characters at most", chars: "Letters, numbers, spaces, - and _ only", bad: "Choose another name" }, lap: "Lap", best: "best", newBest: "new best" },
    // a lap under the record time (Course.js RECORD, Circuit.js RECORD for the truck): a link on the result card opens an
    // email to Oscar; {time} and {date} are filled in, the visitor adds a name and sends it
    record: { text: "Record lap. Email it to me", href: "mailto:obasaula [at] gmail [dot] com", subject: "Record lap",
      body: "Jet lap: {time} s\nDate: {date}\nName: ", subjectCar: "Record lap, truck",
      bodyCar: "Truck lap: {time} s\nDate: {date}\nName: " },
    car: { board: "Fastest laps, truck", start: "Start", started: "Race started", lap: "Lap", best: "best", newBest: "new best", respawn: "Back at the checkpoint", restarted: "Race restarted" },
    leaderboard: {
      url: "https://uvxdpivsouktdstdbtjq.supabase.co",
      key: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InV2eGRwaXZzb3VrdGRzdGRidGpxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU3MzY0MDYsImV4cCI6MjExMTMxMjQwNn0.7LMBlol7leZ6_Wvj49za8iyVlC6KK7Cnb4oOfPgz9VQ",
    },
    // doors (world/game/Room.js): walk up and a sign shows `tab`, `name` and `go`; `label` floats over the door.
    // `tab` is the door's stop on the road (world/game/Layout.js STOP_AT order), the same number the road and map show.
    // The one without href is the cabin: it leads into the room. The others open a page: frame: true opens it inside the
    // world (the white light, then the page); frame: false leaves the world (github.com refuses to be framed).
    // href is relative to world/index.html. place.html?id=<id> draws world.destinations[id].
    // interior: "<id>" leads into that 3D room (world.interiors[id], models/interior-<id>.glb); href is the fallback.
    doors: [
      { id: "room",    tab: "Exit 9", name: "My room",          label: "Room",    go: "Go in", color: "#f2c94c" },
      { id: "bullets", tab: "Exit 6", name: "Falcon Bullets",   label: "Bullets", go: "Go in", color: "#5fb3cf", href: "https://osc4rb.github.io/squad-tools/bullets/", frame: true, interior: "bullets" },
      { id: "matcher", tab: "Exit 6", name: "Coaching matcher", label: "Matcher", go: "Go in", color: "#9fe0b7", href: "sites/matcher.html", frame: true, interior: "matcher" },
      { id: "cs37",    tab: "Exit 5", name: "CS-37 site",       label: "CS-37",   go: "Go in", color: "#ef8a6f", href: "https://osc4rb.github.io/squad-tools/", frame: true, interior: "cs37" },
      { id: "hangar",  tab: "Exit 1", name: "Hangar",           label: "Hangar",  color: "#f2c230" },
      { id: "lab",     tab: "Exit 3", name: "RF lab",           label: "Lab",     go: "Go in", color: "#b6f04a", href: "sites/lab.html", frame: true, interior: "lab" },
      { id: "garage",  tab: "Exit 2", name: "Garage",           label: "Garage",  go: "Go in", color: "#e5373b", href: "sites/garage.html", frame: true, interior: "garage" },
      { id: "mission", tab: "Exit 4", name: "Mission control",  label: "Mission", go: "Go in", color: "#3f6fe0", href: "sites/mission.html", frame: true, interior: "mission" },
      { id: "studio",  tab: "Exit 7", name: "Studio",           label: "Studio",  go: "Go in", color: "#ff4fd8", href: "sites/studio.html", frame: true, interior: "studio" },
    ],
    // the 3D rooms behind the doors (world/game/Room.js): each thing's one-word hover label, and what a click opens:
    // project = a home.projects title (its panel), page = a page in the world's frame (relative to world/index.html),
    // record = home.sections item leads added to the project panel; the way out uses room.labels.exit
    // every town house has a door into one of the rooms' models, without the project things (world/game/Room.js)
    houses: { tab: "", name: "House", go: "Go in", color: "#c98b4a" },
    interiors: {
      bullets: { title: "Falcon Bullets", things: {
        monitor: { label: "Tracker",    page: "https://osc4rb.github.io/squad-tools/bullets/" },
        board:   { label: "Bullets",    project: "Falcon Bullets", page: "https://osc4rb.github.io/squad-tools/bullets/" },
        printer: { label: "Report",     project: "Falcon Bullets" } } },
      matcher: { title: "Coaching matcher", things: {
        laptop:  { label: "Matcher",    page: "sites/matcher.html" },
        board:   { label: "Pairs",      project: "Honors coaching matcher" },
        phone:   { label: "Chats",      project: "Honors coaching matcher", page: "sites/matcher.html" } } },
      cs37: { title: "CS-37 site", things: {
        screen:  { label: "Site",       page: "https://osc4rb.github.io/squad-tools/" },
        binder:  { label: "Summary",    project: "CS-37 squadron site" },
        board:   { label: "CS-37",      project: "CS-37 squadron site", page: "https://osc4rb.github.io/squad-tools/" } } },
      hangar: { title: "Hangar", things: {
        board:    { label: "Hangar",     page: "sites/hangar.html" } } },
      lab: { title: "RF lab", things: {
        monitor: { label: "Lab",        page: "sites/lab.html" },
        rack:    { label: "ADS-B",      project: "ADS-B position verification" } } },
      garage: { title: "Garage", things: {
        drone:   { label: "Drone",      project: "Drone flight-data logger", record: [ "NASA University Leadership Initiative, Task 1B." ] },
        bench:   { label: "Logger",     page: "sites/garage.html" } } },
      mission: { title: "Mission control", things: {
        wall:    { label: "Mission",    page: "sites/mission.html" },
        board:   { label: "NASA",       page: "sites/mission.html" } } },
      studio: { title: "Studio", things: {
        screen:  { label: "Island",     project: "The island" },
        board:   { label: "Studio",     page: "sites/studio.html" } } },
    },
    // the places behind doors 3 and 6-9 (world/place.html?id=<id>). Each picks its content by title or lead from this file:
    // projects = home.projects titles, record = home.sections item leads,
    // pipeline: true = the ADS-B detection pipeline (flagships.feature), links = real outside pages.
    // Palettes after the real spaces:
    //   lab     an RF lab: carbon-loaded absorber foam (near black), an ESD bench mat, a yellow-green analyzer trace
    //   garage  a mechanic's garage: painted block wall, sealed concrete, tool-chest red (Pantone 186 C, #C8102E)
    //   mission mission control: NASA blue #0B3D91 deepened for the room, NASA red #FC3D21 (NASA graphics standards)
    //   studio  a dark studio lit by its screens: near-black #070b12, screen cyan #4fe3ff
    //   matcher the door's own mint (#9fe0b7) on a dark green-grey
    destinations: {
      matcher: { title: "Coaching matcher",
        palette: { bg: "#0f1a16", panel: "#16241f", line: "#2a3d35", ink: "#e8f3ee", mu: "#93aaa0", ac: "#9fe0b7" },
        projects: [ "Honors coaching matcher" ],
        links: [ { label: "GitHub", href: "https://github.com/osc4rb/martinson-coaching-match" } ] },
      lab: { title: "RF lab",
        palette: { bg: "#111416", panel: "#1b2329", line: "#2e3b44", ink: "#e6ecee", mu: "#94a3ab", ac: "#b6f04a" },
        projects: [ "ADS-B position verification" ],
        pipeline: true,
        links: [ { label: "LocaRDS dataset", href: "https://doi.org/10.5281/zenodo.4298998" } ] },
      garage: { title: "Garage",
        palette: { bg: "#e4e1da", panel: "#f4f2ee", line: "#c9c4ba", ink: "#1d1d1f", mu: "#5f5b54", ac: "#c8102e" },
        projects: [ "Drone flight-data logger" ],
        record: [ "NASA University Leadership Initiative, Task 1B." ] },
      mission: { title: "Mission control",
        palette: { bg: "#06142f", panel: "#0a1c45", line: "#1d3d7c", ink: "#f2f5fb", mu: "#9fb0d0", ac: "#fc3d21" },
        record: [ "Azimuth.", "Astronaut Scholarship Foundation." ] },
      studio: { title: "Studio",
        palette: { bg: "#070b12", panel: "#0c131e", line: "#173440", ink: "#eaf6ff", mu: "#8a9bb0", ac: "#4fe3ff" },
        projects: [ "The island" ] },
    },
    // labels of the pages in world/sites/ that are not in home.sections (each page's own furniture). Every page also has
    // `about` (whose it is and what it is about, under the title) and `key` (how to read the drawing), after husam.world's
    // pages, which say both in a line or two under the title
    sites: {
      // research by altitude: each home.sections research item sits at the height of what it studies (at = metres:
      // 400 ft is the small-drone ceiling, 35,000 ft airliner cruise, 100 km the Kármán line)
      research: { hint: "Scroll up", jump: "Jump", ft: "ft", km: "km",
        about: "Oscar Basaula's research, each piece at the height of what it studies.",
        levels: [
          { at: 0, name: "Ground level", items: [ "Journal of Student Research.", "Western Regional Honors Conference, UNLV." ] },
          { at: 121.92, name: "Small-drone ceiling", items: [ "NASA University Leadership Initiative, Task 1B." ] },
          { at: 10668, name: "Airliner cruise", items: [ "ADS-B position verification, solo paper." ] },
          { at: 100000, name: "Kármán line" } ] },
      // the papers on the room's shelf (world.room.papers) as sheets in a pile; body = the sheet's text ("" for none), or
      // project = the home.projects title whose text it shows; kind = how each is set: paper
      // (a two-column conference paper), abstract (a conference submission), poster, journal. JSR's title, authors and
      // date are its Crossref record (doi 10.47611/jsrhs.v13i2.6746); the firearm study's authors are the WRHC item's
      papers: { affiliation: "U.S. Air Force Academy", submitted: "Submitted", accepted: "Accepted", presented: "Poster and talk",
        pages: [
          { lead: "ADS-B position verification, solo paper.", kind: "paper", status: "accepted", title: "Verifying ADS-B Position Claims with Learned Signal-Strength Maps", authors: [ "Oscar Basaula" ], venue: "AICAP 2027, Singapore", project: "ADS-B position verification" },
          { lead: "Western Regional Honors Conference, UNLV.", kind: "poster", title: "Permitless Carry Laws and Firearm Mortality in the United States", authors: [], venue: "Western Regional Honors Conference · UNLV", body: "Presented the research to the conference, defended it in questions, and helped the team build the poster." },
          { lead: "Journal of Student Research.", kind: "journal", title: "Hydrocephalus: Current State of Diagnostics and Treatment", authors: [ "Oscar Basaula" ], venue: "Journal of Student Research", issue: "Volume 13, Issue 2 · May 2024", doi: "10.47611/jsrhs.v13i2.6746", body: "Hydrocephalus and cranial nerve dysfunction, and their socio-economic impact worldwide." } ] },
      // in home.sections → building order: each tool's picture (a real screenshot) and its repo for the commit days (tools/commit_days.py)
      building: { images: [ "img/bullets.jpg", "img/matcher.jpg", "img/cs37.jpg", "../../assets/world-hero-800.webp" ],
        repos: [ "squad-tools/bullets", "martinson-coaching-match", "squad-tools", "flight-portfolio" ], from: "from:", commits: "commits", commit: "commit",
        // the contribution calendar: each tool's cells in the colour of its door (world.doors); squad-tools/bullets is a
        // path inside squad-tools, so totals count each repo once
        doors: [ "bullets", "matcher", "cs37", "studio" ],
        head: "{commits} commits on {days} days, {from} to {to}.",
        days: [ "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun" ],
        hint: "Tool · commits",
        about: "The tools Oscar Basaula has built, and the days he wrote code for them.",
        stats: { busiest: "Busiest day", run: "Longest run", runUnit: "days in a row", days: "Days with commits", span: "of {n} from first to last", tools: "Tools", open: "Open" } },
      // the room's board as a lobby directory letter board: every home.projects title and the door it lives behind
      // (world.doors id; the hangar's things repeat the flight work, so each project is listed at its own room)
      projects: { cols: [ "Project", "Door" ], open: "Open",
        where: { "ADS-B position verification": "lab", "Drone flight-data logger": "garage",
          "Falcon Bullets": "bullets", "Honors coaching matcher": "matcher", "CS-37 squadron site": "cs37", "The island": "studio" } },
      // outside the classroom as a player-piano roll: one lane per home.sections life item, perforated where it ran
      outside: { play: "Play", stop: "Stop", now: "now",
        about: "What Oscar Basaula does outside class, from 2014 to now." },
      // the garage: Oscar's review of the logs of two test flights (Tarot 450 quadcopter, 8 April 2026), as a run report.
      // Each finding is one he wrote up in the flight-logger documentation (Known issues); next = what has happened since or
      // is planned ('' for nothing yet). ms = [ logged step, target step ]; dup = duplicate rows per 100 (1,085 of 2,648)
      garage: { title: "Flight-log review", log: "Two test flights, quadcopter, 8 April 2026", run: "Review", again: "Review again", fail: "Fail", fixed: "Next",
        logged: "Logged", target: "Target", ms: [ 100, 10 ], dup: 41, rows: "rows", dupLabel: "repeat the timestamp before them",
        about: "Oscar Basaula's review of the flight logs in NASA's electric-aircraft project.",
        findings: [
          { check: "Battery sense", text: "The battery board read a flat 10.9 V while the autopilot read 16.0 V falling to 14.1 V. Both channels sat near 0.576 V.", fix: "A bench test and a multimeter check are planned. The delta wing reads the battery from the autopilot's power module." },
          { check: "Timestamps", text: "Steps of 100 ms against the 10 ms target: 1,085 of 2,648 rows (41%) repeat the timestamp before them.", fix: "A log checker now flags missing, empty and out-of-range columns and prints each log's row rate." },
          { check: "Clock", text: "The real-time clock column took only two values across the flight.", fix: "" },
          { check: "Units", text: "The IMU columns were labelled in units the autopilot does not send, so accelerations plotted about 2% high.", fix: "The flight-logger documentation now has a unit reference for every column." } ] },
      // the lab as bands: each band's frequency in MHz is its code, drawn big in characters and filled with binary; below
      // it the band's own structure as text, from the protocol or band plan only (no measured traces):
      //   1090  an ADS-B extended squitter: 8 µs preamble, 112 bits pulse-position coded (0.5 µs pulses). The frame is the
      //         public textbook example 8D4840D6202CC371C32CE0576098, decoded on the page; it is not from Oscar's data
      // project = home.projects title, record = its home.sections lead
      lab: { bands: "Bands", now: "Now showing", mhz: "MHz",
        about: "Oscar Basaula's radio work, by frequency.",
        presets: [
          { key: "1090", name: "ADS-B", project: "ADS-B position verification", record: "ADS-B position verification, solo paper.",
            frame: "8D4840D6202CC371C32CE0576098", hint: "One ADS-B message: a public example frame, decoded field by field.",
            read: [ [ "Frame", "120 µs" ], [ "Data", "112 bits" ], [ "Pulse", "0.5 µs" ] ],
            fields: { pre: [ "Pre", "Preamble" ], DF: [ "DF", "Downlink format" ], CA: [ "CA", "Capability" ], ICAO: [ "ICAO", "Aircraft address" ],
              ME: [ "ME", "Message" ], PI: [ "PI", "Parity" ] },
            me: { tc: "Type", call: "Callsign" }, bits: "bits",
            links: [ { label: "LocaRDS dataset", href: "https://doi.org/10.5281/zenodo.4298998" } ] } ] },
      // mission control as an EVA cuff checklist: a page per item (record = its home.sections lead), its steps taken
      // from that item's own text; done = it has happened
      mission: { cover: "Cuff checklist", note: "Note", contents: "Contents",
        pages: [
          { tab: "Azimuth", record: "Azimuth.", steps: [
            { t: "Base visits and industry visits", when: "Jun 2026", done: true },
            { t: "Space-domain-awareness physics elective", when: "Jun 2026", done: true },
            { t: "Satellites and star clusters on the one-meter and half-meter telescopes", when: "Jun 2026", done: true },
            { t: "Apollo Dagger: electronic warfare, orbital warfare, missile warning", when: "Jun 2026", done: true },
            { t: "Classified briefings", when: "Jun 2026", done: true } ] },
          { tab: "ASF", record: "Astronaut Scholarship Foundation.", steps: [
            { t: "First stage", when: "2026", done: true },
            { t: "Endorsement", when: "2026", done: true } ] } ] },
      // the studio as a large-letter postcard: each letter of `place` filled with a real render; the back carries the
      // features as the message and the site's address
      studio: { greeting: "Greetings from the", place: "Island", turn: "Turn over", front: "Front", postcard: "Post card",
        address: [ "osc4rb.github.io", "/flight-portfolio" ], fly: "Open the island", back: "Back to the island",
        stills: [ "img/still-town.webp", "img/still-plaza.webp", "img/still-airfield.webp", "../../assets/world-hero-1200.webp" ],
        featuresLabel: "Features",
        features: [ "Walk, drive the truck and fly the jet anywhere on the island.", "A timed flight course through sea arches and gates, with a lap leaderboard.",
          "The résumé on a computer inside the world.", "Rooms behind doors: my room, and a room for each project.", "Bail out of the jet and land by hang glider.",
          "Day and night, wind, water and falling leaves." ],
        },
      // the matcher's match day, played with anonymous marks (no real cadets, no real counts): its steps, from its own
      // description; repo = its commit days in data/commits.json
      matcher: { partners: [ "Coach", "Coachee" ], day: "Match day", play: "Run match day", again: "Run again", open: "GitHub",
        steps: [ "The form responses are read", "Every answer is weighed", "Each coachee is paired with a coach, within each coach's cap", "The group chats open" ],
        repo: "martinson-coaching-match", commits: "commits", commit: "commit" },
      // the hangar as an airfield sign array (FAA AC 150/5340-18): the location sign is the hangar, and each flight project
      // (world.hangar.projects) gets a direction sign with its world.interiors.hangar label, pointing to the room page it
      // lives in (that thing's page; the room's name from world.doors). arrows: the sign's arrow for each project, in order
      hangar: { arrows: [ "left", "up-left", "up-right", "right" ] },
      // leadership as a crowd that regroups (after The Pudding): one mark per person, only the counts in the items' own
      // text (home.sections leadership); the Forensics role has no count, so its marks are its five duties
      leadership: { pick: "Roles", you: "Oscar", plus: "+",
        about: "Oscar Basaula's four leadership roles, and the people each one serves.",
        roles: [
          { lead: "Class of 2029 Representative, Martinson Cadet Leadership.", n: 80, count: "about 80", what: "his class" },
          { lead: "Cadet Supervisor, Cadet Squadron 37.", n: 1, count: "1", what: "Class of 2030 cadet" },
          { lead: "Skyraider Scoop, Cadet Squadron 37.", n: 100, count: "100+", what: "readers", co: 2, coWhat: "co-writers" },
          { lead: "Public Affairs Officer, USAFA Forensics.", duties: [ "Media", "Photography", "Achievements", "Alumni tracking", "Gear" ], count: "5", what: "duties" } ] },
      // honours as a line-printer printout: the odds printed in characters, one mark per `unit` people (or per `unit` of
      // the field when only a share is known), the ones who got it in red; the banner is the odds, each big figure made
      // of its own character. of = how many entered, in = how many got it, pct = the top share; all from the items' text
      honors: { oneIn: "1 in", top: "Top",
        about: "Oscar Basaula's honors, printed at their odds.",
        odds: [
        { lead: "USA Biology Olympiad, national top 50.", of: 12000, in: 50, unit: 10, who: "competitors", got: "national top 50" },
        { lead: "Coca-Cola Scholars semifinalist.", of: 105000, in: 1336, unit: 100, who: "applicants", got: "semifinalists" },
        { lead: "National Merit Commended Scholar.", of: 1500000, pct: [ 2, 3 ], unit: 1000, who: "PSAT/NMSQT takers", got: "Commended, top 2%", range: "to 3%" },
        { lead: "AIME qualifier.", pct: [ 5, 5 ], unit: "0.1%", who: "of AMC 12 takers", got: "AIME qualifiers" } ] },
    },
    // the page each of the five people opens in the frame (world/game/Stations.js), by home.sections id
    pages: { research: "sites/research.html", building: "sites/building.html", leadership: "sites/leadership.html", honors: "sites/honors.html", life: "sites/outside.html" },
    // the frame a door opens inside the world (Room.js): its button back
    portal: { back: "← Back to the island" },
    // the hangars. open: E at the start hangar's office door (Hangar.js). title, projects: the airfield sign page
    // (world/sites/hangar.html), the flight work picked by title from home.projects. things: the runway hangar you walk
    // through (world/game/HangarDoors.js), the side work outside the main projects, each on its stand (Thing_<key> in
    // garage.glb): label over it, the card's title, when, lead and text, and the words on its picture (poster: title,
    // then the conference; cover: the proposal's cover)
    // heads: the two box headings on every poster (after Oscar's WRHC poster template, assessingslate 48x36)
    hangar: { title: "Hangar", open: "Open the door", projects: [ "ADS-B position verification", "Drone flight-data logger" ],
      heads: [ "Summary", "The work" ],
      things: {
        // section: the CV section the card's footer links to (research when left out); null: none, as it is not on the CV
        echo: { label: "SUITS", title: "LUNARIS ECHO", section: null, when: "Oct–Nov 2026", lead: "NASA SUITS proposal.",
          text: "Submitted LUNARIS ECHO, a 23-page proposal to the NASA SUITS competition for an augmented-reality display for spacesuits, with a fellow cadet and students from Wisconsin–Madison and UC Berkeley. Astronauts on a spacewalk are limited by oxygen, battery and time, and whoever goes back out often resumes interrupted work with little context. We built 12 machine-learning models that predicted the suit's remaining resources, to set time limits and suggest the next task, and a heads-up display that showed the next astronaut what was finished and how to continue.",
          cover: [ "LUNARIS ECHO", "NASA SUITS", "23 pages" ] },
        vibrnet: { label: "VIBRNET", title: "VIBRNET", section: null, when: "Summer 2026", lead: "Independent project. Software for low-cost vibration sensors dropped by a drone.",
          text: "In combat, noise everywhere makes it hard to track enemy movement when no assets are in the area. My idea was to drop small vibration sensors from a drone, each under $20, so hundreds could be used without straining a budget. I wrote the sensor software, the radio gateway, the live display and the code that releases the sensors from the drone. This work led to my spot on the ECE 499 team.",
          poster: [ "VIBRNET: Drone-Dropped Vibration Sensors", "Independent project · Summer 2026" ] },
        // side projects (cleared by Oscar, 3 Dec 2026): things he works on for himself, each on a lectern (HangarDoors SPOTS)
        sync: { label: "Sync", title: "Two-PC sync", section: null, when: "2026–now", lead: "Personal project.",
          text: "A method I devised to bridge my two PCs through an external drive: the scripts find the drive by a marker file, and one command before leaving a PC and one after arriving carry every project, AI chat and agent memory across. Nothing goes to the cloud, and credentials never sync.",
          cover: [ "Two-PC sync", "Personal project" ] },
        memory: { label: "Memory", title: "Memory system", section: null, when: "2026–now", lead: "Personal project, on its way to a product.",
          text: "Extra context for the AI agents that work through my files all day: what each project is, what has been decided and what comes next, kept where every agent reads it first, so they help me better and pick up where the last one stopped.",
          cover: [ "Memory system", "Personal project" ] },
        simba: { label: "Simba", title: "Simba", section: null, when: "2026–now", lead: "Personal project.",
          text: "A voice assistant for my own desktop, like JARVIS but for my personal use: I speak, it works out what I want, carries it out on the PC and answers out loud.",
          cover: [ "Simba", "Voice assistant" ] },
        ncur: { label: "NCUR", title: "NCUR 2027, Grand Rapids", when: "Apr 2027", lead: "ADS-B position verification.",
          text: "The ADS-B paper submitted as a poster to the National Conference on Undergraduate Research, April 2027.",
          poster: [ "ADS-B Position Verification", "National Conference on Undergraduate Research 2027 · Grand Rapids" ] },
        wrhc: { label: "WRHC", title: "WRHC, UNLV", when: "2026", lead: "Permitless carry laws and U.S. firearm mortality.",
          text: "A quasi-experimental study, presented with my team at the Western Regional Honors Conference. I learned the team's statistical methods, did much of the work on the poster, and presented and defended the findings at the conference.",
          poster: [ "Permitless Carry Laws and U.S. Firearm Mortality", "Western Regional Honors Conference · UNLV" ] } } },
    returned: "Back on the island",
    // the 24 tokens hidden round the island (world/game/Tokens.js). lines[n - 1] shows when you pick up your n-th
    // token (whichever one it is); `all` shows after the 24th, when the last token drops somewhere on the map.
    // `reward` is the card the last token opens: Oscar's product, to be named. href: where the button goes
    // (a sign-up page, or mailto); code: an optional code shown on the card, empty for none.
    tokens: {
      title: "Tokens",
      lines: [
        "Huh. What's this?",
        "Wonder what this is, huh?",
        "You wish you knew.",
        "Find all 24 across the map to find out.",
        "Each one has its own mark.",
        "Keep going.",
        "No, it doesn't do anything. Yet.",
        "A third of the way.",
        "Some are where nobody walks.",
        "You're putting real effort into this.",
        "Some are higher than you think.",
        "Halfway. Respect.",
        "It's not a coin.",
        "Don't you have homework?",
        "The jet sees what the road doesn't.",
        "Most people stop about here.",
        "Wow. You have a lot of time on your hands.",
        "Honestly, I'm impressed.",
        "Five more. You're committed now.",
        "Four. No turning back.",
        "Three.",
        "Two. Try the rocks out at sea.",
        "One left. You're almost in.",
      ],
      all: "The last token dropped somewhere on the map.",
      reward: {
        eyebrow: "Early access",
        // a placeholder until the owner names the product; a code shows only when set
        title: "Something I'm building",
        // the company line as on a LinkedIn profile: the Stealth Startup logo (its LinkedIn page, corners filled black), the name, the status
        org: { img: "rooms/screens/stealth-logo.webp", name: "Stealth Startup", sub: "Building now" },
        text: "You found all 25. I'm building something I can't show yet. Email me at obasaula [at] gmail [dot] com and you're first in when it opens.",
        code: "",
        cta: "Get on the list",
        href: "mailto:obasaula [at] gmail [dot] com?subject=Early%20access",
        close: "Back to the island",
      },
    },
    // the jet's messages (world/game/Jet.js); crash: the reason, then `back`
    jet: {
      enter: "W throttle · Shift boost",
      up: "E bails out",
      down: "B brakes",
      back: "Here we go again",
      crash: { runway: "Ran off the runway", crashed: "Crashed", splash: "Splashdown", rock: "Hit the rock" },
      // the jet as a taxi (world/game/JetTaxi.js): L near a place lands beside it; J (or the button) calls the jet,
      // which drops a rope; E grabs it and lets go, C climbs in
      land: "Land", noRoom: "No room to land",
      call: "Jet", callTitle: "Call the jet (J)", calling: "Jet on its way", near: "Jet nearby",
      grab: "Grab the rope", letGo: "Let go", climbIn: "Climb in",
    },
    // what E does (world/game/Modes.js): the prompt by the truck, jet and computer, getting out, the five people
    // (read, then their title), and the toast when you get in the truck
    prompts: {
      car: "Drive the car",
      truck: "Drive the truck", jet: "Fly the jet", computer: "Use the computer",
      getOut: "Get out", climbOut: "Climb out", bailOut: "Bail out",
      read: "Read", chest: "Open",
      drive: "",
    },
    // the browser tab's scrolling title (world/game/TabTitle.js, after Bruno's Title.js); remove it to keep the page title
    title: { foot: "🚶", drive: "🛻", fly: "✈️", glide: "🪂", tree: "🌳" },
    // the room: hover labels and panel titles for the things in the room; the shelf holds the items of
    // `home` whose lead is in `papers`
    room: {
      back: "← Back", backTitle: "Back to the island (E)", panelBack: "Back", screenBack: "← Back",
      labels: { computer: "CV", board: "Projects", shelf: "Papers", phone: "Contact", laptop: "Building", trophy: "Honors", jet: "Aerospace", poster: "The island", radio: "Radio", exit: "Exit" },
      // the home.projects title the poster opens
      poster: "The island",
      // the page each thing opens in the frame (world/game/Room.js); the phone opens the mailbox letter
      pages: { board: "sites/projects.html", shelf: "sites/papers.html", laptop: "sites/building.html", trophy: "sites/honors.html", jet: "sites/hangar.html", poster: "sites/studio.html" },
      papers: [
        "ADS-B position verification, solo paper.",
        "Western Regional Honors Conference, UNLV.",
        "Journal of Student Research.",
      ],
    },
    // music in the rooms (world/game/Room.js), there to listen to while exploring. The guitar in Oscar's room plays
    // "Neon" (his own recording at `neon` once it exists, else the official video in a small corner player) and lights
    // the sign; the studio's piano plays its pieces in turn (file = the excerpt, keys = its key motion). Paths are
    // relative to world/index.html; sources and licences are in world/rooms/music/SOURCES.md
    music: {
      neon: "",                     // set to "rooms/music/neon.mp3" once Oscar adds his own recording
      neonVideo: "p7p72OchGV0",
      neonStart: 0,
      strum: "rooms/music/strum.mp3",
      strumCredit: { text: "Guitar chord: Silcon, Wikimedia Commons, ", licence: "CC BY-SA 3.0", url: "https://creativecommons.org/licenses/by-sa/3.0/" },
      sign: "osc4rb",
      labels: { guitar: "Neon", piano: "Piano" },
      close: "Close",
      piano: [
        { title: "Scherzo No. 1, Op. 20", by: "Chopin", file: "rooms/music/chopin-scherzo-1.mp3", keys: "rooms/music/chopin-scherzo-1.keys.json", credit: { text: "Alice Hwang, Musopen, ", licence: "CC0 1.0", url: "https://creativecommons.org/publicdomain/zero/1.0/" } },
        { title: "Liebestraum No. 3", by: "Liszt", file: "rooms/music/liszt-liebestraum-3.mp3", keys: "rooms/music/liszt-liebestraum-3.keys.json", credit: { text: "Martha Goldstein, Wikimedia Commons, excerpt trimmed and faded, ", licence: "CC BY-SA 2.0", url: "https://creativecommons.org/licenses/by-sa/2.0/" } },
        { title: "Sonata Op. 2 No. 2", by: "Beethoven · I. Allegro vivace", file: "rooms/music/beethoven-op2-no2.mp3", keys: "rooms/music/beethoven-op2-no2.keys.json", credit: { text: "Piano samples: FreePats, from the Zenph Studios Yamaha Disklavier Pro samples, ", licence: "CC BY 3.0", url: "https://creativecommons.org/licenses/by/3.0/" } },
      ],
    },
    // what the robot says when something happens (world/game/Walker.js react): a few short lines each, picked at
    // random, never the same twice in a row
    robot: {
      ouch: ["Ow!", "Ow. Hot.", "That stung.", "My paint!", "Ears. Ringing."],
      boom: ["Whoa.", "What was that?", "Someone found the crates.", "Loud."],
      zap: ["Bzzt.", "Rebooting.", "Fully charged.", "That tickled.", "Every circuit, all at once."],
      crash: ["I meant to do that.", "Back to the hangar, then.", "Note: the ground is hard.", "Ow. Sorry, jet."],
      splash: ["Wet. Very wet.", "Robots and salt water. Great.", "Not the landing I planned."],
      bail: ["Eject!", "Bye, jet.", "See you down there."],
      call: ["Taxi!", "Over here!"],
      wreck: ["What a terrible driver.", "That hurt. I heard it from here.", "It hit everything on the way.", "Who taught this truck to drive?", "Ouch. The truck felt that one."],
      rope: ["Hold on tight.", "Don't look down.", "Going up!"],
      letgo: ["Letting go!", "Here goes.", "Geronimo!"],
      dropoff: ["Door to door.", "Thanks for the lift.", "Right on the spot."],
      glide: ["Stuck the landing.", "Feet down. All good.", "Smooth."],
      wet: ["Swimming back.", "Wrong kind of landing.", "Glub."],
      coin: ["Coin!", "Shiny.", "Another one.", "Mine now."],
      fall: ["Oof.", "My knees.", "That was high.", "Ow, my bolts."],
      fast: ["Wheee!", "Hang on!", "Faster!", "Who needs brakes?"],
      door: ["Let's look inside.", "Knock knock.", "Wipe your feet."],
      lap: ["Lap done!", "Clean lap.", "Again?"],
      fastLap: ["Under 30 seconds!", "That's a fast one.", "Podium time."],
      treasure: ["Arr!", "Arr! Pirate gold!", "Yo ho ho!", "Shiver me bolts!", "X marks the spot."],
    },
    from: "Oscar",
    quests: [
      { goal: "takeoff",  at: "jet",      text: "Hey! The jet is right beside you: press E to get in, then hold W to roll out, and let go once the wheels leave the ground.",
        away: "Hey! Press J and the jet comes to you: grab its rope with E, then press C to climb in." },
      { goal: "lap",      at: "circuit",  text: "Nice. See the yellow ring low over the runway? Nose down with S and fly through it to start a lap, then follow the gates round the mountains." },
      { goal: "land",                    text: "Good flying! Now bring it down on the runway: throttle back with B and keep the wings level." },
      { goal: "computer", at: "computer", text: "The computer where you started has my résumé on its screen. Walk up to it and press E." },
      { goal: "room",     at: "room",     text: "My room is the cabin on the west shore. Follow the road, stop on its pad and go in." },
      { goal: "people",   at: "people",  text: "Five people wait at stops along the road, each with one part of what I do. Go and say hi to all of them." },
      { goal: "blimp",    at: "blimp",    text: "The blimp circling the island carries my links. Fly close and they pop up." },
      { goal: "explorer",                text: "The road loops the island past every project in order. Drive it and pull in at each stop." },
      { goal: "secret",                  text: "Last one, if you like a challenge: a gold ring is hidden high above the island." },
    ],
    done: "That's everything. Thanks for flying by!",
  },

  contact: {
    eyebrow: "DIRECT CONNECT",
    title: "Let's Build Something Extraordinary.",
    text: "Open to research collaborations, summer internships and hard problems in drones, RF and autonomy.",
    email: "c29oscar [dot] basaula [at] afacademy [dot] af [dot] edu",
    copyLabel: "Copy Email Address",
    links: [
      { label: "github.com/osc4rb", href: "https://github.com/osc4rb" },
      { label: "LinkedIn",          href: "https://www.linkedin.com/in/oscar-basaula-33015731a/" },
      { label: "Email me",          href: "mailto:c29oscar [dot] basaula [at] afacademy [dot] af [dot] edu" },
    ],
    footer: ["© 2026 Oscar Basaula."],
  },
};

// Every address in this file is written "name [at] domain [dot] com", so the plain address is in no page. FLIGHT_MAIL
// turns one back (the copy buttons use it), and a click on a mailto link written that way opens mail with the real
// address, keeping its subject and body. Wherever an address shows, its [at] and [dot] are wrapped in
// <span class="fm-sep"> as they reach the page, so each stylesheet can colour them (front.css, flight.css, world.css).
window.FLIGHT_MAIL = s => String(s == null ? '' : s).replace(/\s*\[at\]\s*/gi, '@').replace(/\s*\[dot\]\s*/gi, '.');
document.addEventListener('click', e => {
  const a = e.target && e.target.closest && e.target.closest('a[href^="mailto:"]'); if (!a) return;
  const h = a.getAttribute('href'); if (!/\[at\]/i.test(h)) return;
  e.preventDefault(); location.href = window.FLIGHT_MAIL(h);
}, true);
(function () {
  const SKIP = 'script,style,textarea,.fm-sep';
  const one = t => {
    const p = t.parentNode; if (!p || !/\[at\]/i.test(t.data) || (p.closest && p.closest(SKIP))) return;
    const f = document.createDocumentFragment();
    for (const part of t.data.split(/(\[(?:at|dot)\])/i)) {
      if (/^\[(at|dot)\]$/i.test(part)) { const s = document.createElement('span'); s.className = 'fm-sep'; s.textContent = part; f.appendChild(s); }
      else if (part) f.appendChild(document.createTextNode(part));
    }
    p.replaceChild(f, t);
  };
  const scan = n => {
    if (!n) return;
    if (n.nodeType === 3) return one(n);
    if (n.nodeType !== 1 || !/\[at\]/i.test(n.textContent || '')) return;
    const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT), list = [];
    while (w.nextNode()) if (/\[at\]/i.test(w.currentNode.data)) list.push(w.currentNode);
    list.forEach(one);
  };
  new MutationObserver(ms => ms.forEach(m => m.type === 'characterData' ? scan(m.target) : m.addedNodes.forEach(scan)))
    .observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  if (document.body) scan(document.body);
})();
