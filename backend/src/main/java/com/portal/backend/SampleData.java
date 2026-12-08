package com.portal.backend;

import com.portal.backend.auth.AppUser;
import com.portal.backend.auth.AppUserRepository;
import com.portal.backend.auth.Role;
import com.portal.backend.domain.*;
import com.portal.backend.domain.Enums.Priority;
import com.portal.backend.domain.Enums.Result;
import com.portal.backend.domain.Enums.RunStatus;
import com.portal.backend.domain.Repos.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.security.SecureRandom;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;

/**
 * Demo content: an "Amazon Copy" shop and a "Prime Video Copy" streaming app, each with modules,
 * tagged test cases and runs at different stages.
 *
 * Runs at startup when SEED_SAMPLE_DATA is true (the default; compose.yaml turns it off locally).
 * It only ever adds: a project whose key (AMZ / PV) already exists is skipped, so restarts change nothing.
 * Sample testers get random passwords; a Test Manager can set one on the People page to log in as them.
 */
@Component
@Order(10)
public class SampleData implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(SampleData.class);

    private final boolean enabled;
    private final TransactionTemplate tx;
    private final AppUserRepository users;
    private final PasswordEncoder encoder;
    private final ProjectRepo projects;
    private final ProjectMemberRepo members;
    private final ModuleRepo modules;
    private final TagRepo tags;
    private final TestCaseRepo cases;
    private final TestCaseVersionRepo versions;
    private final TestRunRepo runs;
    private final TestRunMemberRepo team;
    private final TestRunItemRepo items;
    private final TestRunItemHistoryRepo history;

    public SampleData(@Value("${app.seed-sample-data:false}") boolean enabled, TransactionTemplate tx,
                      AppUserRepository users, PasswordEncoder encoder, ProjectRepo projects, ProjectMemberRepo members,
                      ModuleRepo modules, TagRepo tags, TestCaseRepo cases, TestCaseVersionRepo versions,
                      TestRunRepo runs, TestRunMemberRepo team, TestRunItemRepo items, TestRunItemHistoryRepo history) {
        this.enabled = enabled;
        this.tx = tx;
        this.users = users;
        this.encoder = encoder;
        this.projects = projects;
        this.members = members;
        this.modules = modules;
        this.tags = tags;
        this.cases = cases;
        this.versions = versions;
        this.runs = runs;
        this.team = team;
        this.items = items;
        this.history = history;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (!enabled) return;
        try {
            tx.executeWithoutResult(s -> seed());
        } catch (RuntimeException e) {
            log.error("Sample data was not loaded", e);
        }
    }

    // ------------------------------------------------------------------ people

    private AppUser owner;
    private AppUser ravi, priya, arjun, neha;

    private void seed() {
        owner = users.findAll().stream().filter(u -> u.getRole() == Role.SUPER_ADMIN || u.getRole() == Role.TEST_MANAGER)
                .min(Comparator.comparing(AppUser::getId)).orElse(null);
        if (owner == null) {
            log.warn("Sample data skipped: no Test Manager exists yet (set ADMIN_EMAIL / ADMIN_PASSWORD).");
            return;
        }
        boolean amz = !projects.existsByKeyIgnoreCase("AMZ");
        boolean pv = !projects.existsByKeyIgnoreCase("PV");
        if (!amz && !pv) return;

        ravi = person("Ravi Kumar", "ravi.kumar@sample.test", Role.TESTER);
        priya = person("Priya Sharma", "priya.sharma@sample.test", Role.TESTER);
        arjun = person("Arjun Mehta", "arjun.mehta@sample.test", Role.TESTER);
        neha = person("Neha Gupta", "neha.gupta@sample.test", Role.TESTER);

        if (amz) amazon();
        if (pv) primeVideo();
        log.info("Sample data loaded (AMZ: {}, PV: {}).", amz, pv);
    }

    private AppUser person(String name, String email, Role role) {
        return users.findByEmailIgnoreCase(email).orElseGet(() -> {
            byte[] b = new byte[24];
            new SecureRandom().nextBytes(b);
            String pw = Base64.getEncoder().encodeToString(b);
            return users.save(new AppUser(email, name, encoder.encode(pw), role));
        });
    }

    // ------------------------------------------------------------------ Amazon Copy

    private void amazon() {
        Project p = project("AMZ", "Amazon Copy",
                "E-commerce storefront: accounts, search, product pages, cart, checkout, orders and Prime.");
        member(p, ravi, Role.TESTER);
        member(p, priya, Role.TESTER);
        member(p, arjun, Role.TESTER);
        member(p, neha, Role.TEST_MANAGER);

        TestModule account = module(p, null, "Account", "Sign up, sign in and profile");
        TestModule search = module(p, null, "Search & Browse", "Search bar, filters and category pages");
        TestModule product = module(p, null, "Product Page", "Details, images, reviews, variants");
        TestModule cart = module(p, null, "Cart", null);
        TestModule checkout = module(p, null, "Checkout", null);
        TestModule address = module(p, checkout.getId(), "Address", null);
        TestModule payment = module(p, checkout.getId(), "Payment", null);
        TestModule card = module(p, payment.getId(), "Card", null);
        TestModule upi = module(p, payment.getId(), "UPI", null);
        TestModule orders = module(p, null, "Orders & Returns", null);
        TestModule prime = module(p, null, "Prime Membership", null);

        Map<String, TestCase> c = new LinkedHashMap<>();
        c.put("signup", tc(p, account, "Sign up with email and OTP", "Email not registered yet", Priority.CRITICAL, "Functional",
                List.of("smoke", "login"),
                "Open Sign up and enter name, email, password | Form accepts input, Continue is enabled",
                "Enter the OTP sent to the email | Account is created and user lands on the home page signed in"));
        c.put("login", tc(p, account, "Sign in with valid email and password", "User account exists", Priority.CRITICAL, "Functional",
                List.of("smoke", "login"),
                "Open Sign in and enter a registered email | Password step is shown",
                "Enter the correct password and submit | User is signed in; header shows 'Hello, <name>'"));
        c.put("badpw", tc(p, account, "Sign in with wrong password shows an error", "User account exists", Priority.HIGH, "Functional",
                List.of("login", "regression"),
                "Enter a registered email and a wrong password | 'Your password is incorrect' is shown, user stays signed out"));
        c.put("forgot", tc(p, account, "Reset a forgotten password", "User account exists", Priority.HIGH, "Functional",
                List.of("login"),
                "Click 'Forgot password' and enter the email | OTP is sent",
                "Enter OTP and a new password | Password is changed and the old one no longer works"));
        c.put("lockout", tc(p, account, "Account locks after 5 failed sign-ins", null, Priority.MEDIUM, "Security",
                List.of("login", "security"),
                "Enter a wrong password 5 times | A captcha / lock message appears and further tries are blocked"));
        c.put("search", tc(p, search, "Search returns relevant products", null, Priority.CRITICAL, "Functional",
                List.of("smoke", "search"),
                "Type 'wireless earbuds' and press Enter | Results page lists earbuds, with the result count shown"));
        c.put("suggest", tc(p, search, "Search suggestions appear while typing", null, Priority.MEDIUM, "UI",
                List.of("search", "ui"),
                "Type 'iph' in the search bar | Up to 10 suggestions starting with 'iph' appear within 300 ms"));
        c.put("filter", tc(p, search, "Filter results by price and rating", "Search results are shown", Priority.HIGH, "Functional",
                List.of("search", "regression"),
                "Set price range 1,000–5,000 | Only products in that range remain",
                "Tick '4 stars & up' | Only products rated 4+ remain; count updates"));
        c.put("noresult", tc(p, search, "Search with no matches shows a helpful message", null, Priority.LOW, "UI",
                List.of("search", "ui"),
                "Search for 'zzqqxx' | 'No results' message with spelling suggestions is shown"));
        c.put("pdp", tc(p, product, "Product page shows price, images and stock", null, Priority.CRITICAL, "Functional",
                List.of("smoke"),
                "Open any product from search | Title, price, image gallery and 'In stock' are shown"));
        c.put("variant", tc(p, product, "Choosing a size/colour updates price and stock", "Product has variants", Priority.HIGH, "Functional",
                List.of("regression"),
                "Pick a different colour | Main image, price and stock update to that variant"));
        c.put("reviews", tc(p, product, "Customer reviews load and can be sorted", null, Priority.LOW, "UI",
                List.of("ui"),
                "Scroll to reviews and sort by 'Most recent' | Reviews reorder by date, newest first"));
        c.put("addcart", tc(p, cart, "Add a product to the cart", null, Priority.CRITICAL, "Functional",
                List.of("smoke", "cart"),
                "On a product page click 'Add to Cart' | Confirmation shown; cart badge increases by 1"));
        c.put("qty", tc(p, cart, "Change quantity in the cart", "Cart has one product", Priority.HIGH, "Functional",
                List.of("cart", "regression"),
                "Set quantity to 3 | Line total and subtotal update to 3x the price"));
        c.put("remove", tc(p, cart, "Remove a product from the cart", "Cart has one product", Priority.MEDIUM, "Functional",
                List.of("cart"),
                "Click 'Delete' on the line | Line is removed; empty-cart message is shown"));
        c.put("persist", tc(p, cart, "Cart is kept after signing out and back in", "Signed in, cart has items", Priority.MEDIUM, "Functional",
                List.of("cart", "regression"),
                "Sign out, then sign in again | Same items and quantities are in the cart"));
        c.put("addr", tc(p, address, "Add a new delivery address", "Signed in, at checkout", Priority.HIGH, "Functional",
                List.of("checkout"),
                "Click 'Add a new address' and fill all fields | Address saved and selected for delivery"));
        c.put("pin", tc(p, address, "Invalid PIN code is rejected", null, Priority.MEDIUM, "Functional",
                List.of("checkout", "regression"),
                "Enter PIN code '12' and save | 'Enter a valid 6-digit PIN code' error is shown"));
        c.put("cardok", tc(p, card, "Pay with a saved credit card", "Saved card on account (test mode)", Priority.CRITICAL, "Functional",
                List.of("smoke", "payment"),
                "Select the saved card and enter CVV | Card is accepted",
                "Place the order | Order confirmation page shows an order number"));
        c.put("carddecl", tc(p, card, "Declined card shows a clear error", "Test card that declines", Priority.HIGH, "Functional",
                List.of("payment", "regression"),
                "Pay with the decline test card | 'Payment declined' shown; order is not placed"));
        c.put("3ds", tc(p, card, "3-D Secure challenge completes", "Test card requiring 3DS", Priority.HIGH, "Security",
                List.of("payment", "flaky"),
                "Pay with the 3DS test card | Bank challenge page opens",
                "Approve the challenge | Returns to the shop and the order is placed"));
        c.put("upi", tc(p, upi, "Pay with UPI collect request", "UPI sandbox VPA", Priority.CRITICAL, "Functional",
                List.of("smoke", "payment"),
                "Choose UPI and enter the sandbox VPA | Collect request is sent; timer is shown",
                "Approve in the sandbox app | Order is confirmed"));
        c.put("upitimeout", tc(p, upi, "UPI request times out after 5 minutes", null, Priority.MEDIUM, "Functional",
                List.of("payment", "flaky"),
                "Start a UPI payment and don't approve it | After 5 minutes 'Payment not completed' is shown with a retry"));
        c.put("review", tc(p, checkout, "Order summary shows correct totals", "Cart with 2 items", Priority.CRITICAL, "Functional",
                List.of("smoke", "checkout"),
                "Go to 'Review your order' | Items, delivery fee, tax and total match the cart"));
        c.put("coupon", tc(p, checkout, "Apply a promo code", "Valid promo code", Priority.MEDIUM, "Functional",
                List.of("checkout", "regression"),
                "Enter the promo code and apply | Discount line appears and total drops accordingly"));
        c.put("history", tc(p, orders, "Order appears in 'Your Orders'", "An order was placed", Priority.HIGH, "Functional",
                List.of("regression"),
                "Open 'Your Orders' | Latest order is listed with date, total and status"));
        c.put("cancel", tc(p, orders, "Cancel an order before it ships", "Order not yet shipped", Priority.HIGH, "Functional",
                List.of("regression"),
                "Click 'Cancel items' and confirm | Order shows 'Cancelled'; refund note is shown"));
        c.put("return", tc(p, orders, "Start a return for a delivered item", "Delivered order within return window", Priority.MEDIUM, "Functional",
                List.of(),
                "Click 'Return or replace items' and pick a reason | Return is created with a pickup date"));
        c.put("primejoin", tc(p, prime, "Start a Prime free trial", "Account without Prime", Priority.HIGH, "Functional",
                List.of("payment"),
                "Click 'Try Prime free' and confirm with a card | Prime badge shows; trial end date is in account settings"));
        c.put("primeship", tc(p, prime, "Prime members see free one-day delivery", "Prime account", Priority.MEDIUM, "Functional",
                List.of("checkout"),
                "Add an eligible item and go to checkout | 'FREE One-Day Delivery' option is offered"));
        c.put("api", tc(p, cart, "Cart API returns 401 without a session", null, Priority.MEDIUM, "API",
                List.of("api", "security"),
                "Call GET /cart without a session cookie | Response is 401 and no cart data is returned"));

        // Runs
        TestRun r1 = run(p, "Release 3.1 – Smoke", "3.1.0", LocalDate.now().minusDays(12), owner,
                "Pre-release smoke on staging.", pick(c, "signup", "login", "search", "pdp", "addcart", "cardok", "upi", "review"),
                List.of(ravi, priya));
        record(r1, Map.of("signup", Result.PASSED, "login", Result.PASSED, "search", Result.PASSED, "pdp", Result.PASSED,
                "addcart", Result.PASSED, "cardok", Result.PASSED, "upi", Result.PASSED, "review", Result.PASSED));
        close(r1);

        TestRun r2 = run(p, "Sprint 42 Regression", "3.2.0-rc1", LocalDate.now().plusDays(3), neha,
                "Full regression of login, search, cart and checkout.",
                pick(c, "badpw", "forgot", "lockout", "filter", "suggest", "noresult", "variant", "qty", "remove", "persist",
                        "addr", "pin", "carddecl", "3ds", "upitimeout", "coupon", "history", "cancel"),
                List.of(ravi, priya, arjun));
        record(r2, Map.of("badpw", Result.PASSED, "forgot", Result.PASSED, "lockout", Result.FAILED, "filter", Result.PASSED,
                "suggest", Result.PASSED, "variant", Result.BLOCKED, "qty", Result.PASSED, "pin", Result.PASSED,
                "carddecl", Result.PASSED, "3ds", Result.RETEST));

        run(p, "Checkout hotfix 3.1.1", "3.1.1", LocalDate.now().plusDays(1), owner,
                "Verify the UPI timeout and coupon fixes.", pick(c, "upi", "upitimeout", "coupon", "review", "cardok"),
                List.of(arjun));
    }

    // ------------------------------------------------------------------ Prime Video Copy

    private void primeVideo() {
        Project p = project("PV", "Prime Video Copy",
                "Streaming app: sign-in, profiles, browsing, playback, downloads, watchlist and subscriptions.");
        member(p, priya, Role.TESTER);
        member(p, arjun, Role.TESTER);
        member(p, neha, Role.TEST_MANAGER);

        TestModule onboarding = module(p, null, "Sign-in & Onboarding", null);
        TestModule profiles = module(p, null, "Profiles", "Adult and kids profiles, PINs");
        TestModule browse = module(p, null, "Browse & Search", "Home rails, categories, search");
        TestModule playback = module(p, null, "Playback", null);
        TestModule player = module(p, playback.getId(), "Video Player", null);
        TestModule subs = module(p, playback.getId(), "Subtitles & Audio", null);
        TestModule downloads = module(p, playback.getId(), "Downloads", "Offline viewing on mobile");
        TestModule watchlist = module(p, null, "Watchlist", null);
        TestModule plans = module(p, null, "Subscriptions & Channels", null);
        TestModule parental = module(p, null, "Parental Controls", null);
        TestModule devices = module(p, null, "Devices", "TV sign-in and device limits");

        Map<String, TestCase> c = new LinkedHashMap<>();
        c.put("signin", tc(p, onboarding, "Sign in with an Amazon account", "Account with active Prime", Priority.CRITICAL, "Functional",
                List.of("smoke", "login"),
                "Open the app and sign in with email and password | Home screen loads with the user's profiles"));
        c.put("trial", tc(p, onboarding, "New user can start a 30-day trial", "Account without Prime", Priority.HIGH, "Functional",
                List.of("payment"),
                "Click 'Start your free trial' and confirm | Trial is active and full catalogue becomes playable"));
        c.put("tvcode", tc(p, devices, "Sign in on a TV with a code", "Signed in on phone", Priority.HIGH, "Functional",
                List.of("tv", "login"),
                "Open the TV app and choose 'Sign in on the web' | A 6-character code is shown",
                "Enter the code at the activation page on the phone | TV signs in within 5 seconds"));
        c.put("limit", tc(p, devices, "Third simultaneous stream is blocked", "Two streams already playing", Priority.MEDIUM, "Functional",
                List.of("playback", "regression"),
                "Start a third stream on another device | 'Too many streams' message is shown; playback doesn't start"));
        c.put("profile", tc(p, profiles, "Create a new profile", null, Priority.HIGH, "Functional",
                List.of("smoke"),
                "Open 'Who's watching?' and add a profile named 'Asha' | Profile appears with its own watchlist"));
        c.put("kids", tc(p, profiles, "Kids profile only shows kids titles", "Kids profile exists", Priority.CRITICAL, "Functional",
                List.of("regression", "parental"),
                "Switch to the kids profile and browse the home screen | Only titles rated 7+ or below are shown"));
        c.put("home", tc(p, browse, "Home screen rails load", null, Priority.CRITICAL, "Functional",
                List.of("smoke"),
                "Open the Home tab | Hero banner plus 'Continue watching' and at least 5 rails load within 3 s"));
        c.put("psearch", tc(p, browse, "Search finds a title by name", null, Priority.HIGH, "Functional",
                List.of("smoke", "search"),
                "Search for 'The Boys' | The series is the first result with its poster"));
        c.put("voice", tc(p, browse, "Voice search on TV", "TV with voice remote", Priority.LOW, "Functional",
                List.of("tv", "search", "flaky"),
                "Hold the mic button and say 'comedy movies' | Results show comedy movies"));
        c.put("play", tc(p, player, "Play a movie from the details page", null, Priority.CRITICAL, "Functional",
                List.of("smoke", "playback", "drm"),
                "Open a movie and press Play | Video starts within 4 s with audio in sync"));
        c.put("resume", tc(p, player, "Resume from where you stopped", "Movie watched halfway", Priority.HIGH, "Functional",
                List.of("playback", "regression"),
                "Open the movie again and press Resume | Playback continues within 5 s of the last position"));
        c.put("skipintro", tc(p, player, "'Skip Intro' jumps past the opening", "Episode with marked intro", Priority.MEDIUM, "UI",
                List.of("playback", "ui"),
                "Play an episode and press 'Skip Intro' when it appears | Playback jumps to the end of the intro"));
        c.put("nextep", tc(p, player, "Next episode autoplays", "Series episode near the end", Priority.MEDIUM, "Functional",
                List.of("playback"),
                "Let the credits start | 'Next episode' countdown shows and the next episode starts at 0"));
        c.put("abr", tc(p, player, "Quality adapts on a slow network", "Network throttled to 2 Mbps", Priority.HIGH, "Performance",
                List.of("playback", "regression"),
                "Play an HD title on the throttled network | Quality drops to SD without stopping; no buffering loop"));
        c.put("hdr", tc(p, player, "4K HDR plays on supported TVs", "4K HDR TV, UHD title", Priority.MEDIUM, "Functional",
                List.of("tv", "drm"),
                "Play a UHD title | '4K HDR' badge shows in the player info"));
        c.put("subs", tc(p, subs, "Turn on English subtitles", null, Priority.HIGH, "Accessibility",
                List.of("accessibility", "playback"),
                "During playback open Audio & Subtitles and choose English [CC] | Subtitles appear and match the dialogue"));
        c.put("audio", tc(p, subs, "Switch audio language to Hindi", "Title with Hindi audio", Priority.MEDIUM, "Functional",
                List.of("playback"),
                "Choose Hindi in the audio menu | Audio switches within 2 s without restarting the video"));
        c.put("dl", tc(p, downloads, "Download an episode", "Mobile app, Wi-Fi", Priority.CRITICAL, "Functional",
                List.of("offline", "smoke"),
                "Tap the download icon on an episode | Progress ring shows; episode appears in Downloads when done"));
        c.put("offline", tc(p, downloads, "Play a download in airplane mode", "Episode downloaded", Priority.CRITICAL, "Functional",
                List.of("offline", "drm"),
                "Turn on airplane mode and play the download | Plays without network"));
        c.put("expiry", tc(p, downloads, "Expired download asks to renew", "Download older than 30 days", Priority.MEDIUM, "Functional",
                List.of("offline", "drm"),
                "Play the expired download while online | 'Renew download' prompt appears and renews the licence"));
        c.put("wifi", tc(p, downloads, "'Wi-Fi only' blocks mobile-data downloads", "Setting 'Download on Wi-Fi only' on", Priority.LOW, "Functional",
                List.of("offline"),
                "Turn Wi-Fi off and start a download | Download waits and shows 'Waiting for Wi-Fi'"));
        c.put("wl", tc(p, watchlist, "Add a title to the Watchlist", null, Priority.HIGH, "Functional",
                List.of("smoke"),
                "Open a title and tap '+ Watchlist' | Title appears at the top of My Stuff > Watchlist"));
        c.put("wlsync", tc(p, watchlist, "Watchlist syncs across devices", "Signed in on phone and TV", Priority.MEDIUM, "Functional",
                List.of("tv", "regression"),
                "Add a title on the phone | It appears in the TV Watchlist after reopening it"));
        c.put("channel", tc(p, plans, "Subscribe to an add-on channel", "Prime account", Priority.HIGH, "Functional",
                List.of("payment"),
                "Open a channel page and start its 7-day trial | Channel's titles become playable"));
        c.put("rent", tc(p, plans, "Rent a movie", "Payment method saved", Priority.HIGH, "Functional",
                List.of("payment", "regression"),
                "Choose 'Rent HD' and confirm | Movie plays; 'Rented: 48 hours left' is shown"));
        c.put("pin", tc(p, parental, "Purchase PIN is required", "Purchase restrictions on", Priority.MEDIUM, "Security",
                List.of("parental", "security"),
                "Try to rent a movie | PIN prompt appears; wrong PIN blocks the rental"));
        c.put("rating", tc(p, parental, "Viewing restriction hides 18+ titles", "Restriction set to 13+", Priority.HIGH, "Functional",
                List.of("parental", "regression"),
                "Browse and search for an 18+ title | It doesn't play without the PIN"));

        TestRun r1 = run(p, "Release 5.4 – Regression", "5.4.0", LocalDate.now().minusDays(20), neha,
                "Full regression before the 5.4 store release.",
                pick(c, "signin", "profile", "kids", "home", "psearch", "play", "resume", "subs", "dl", "offline", "wl", "rent", "rating"),
                List.of(priya, arjun));
        record(r1, Map.ofEntries(Map.entry("signin", Result.PASSED), Map.entry("profile", Result.PASSED), Map.entry("kids", Result.PASSED),
                Map.entry("home", Result.PASSED), Map.entry("psearch", Result.PASSED), Map.entry("play", Result.PASSED),
                Map.entry("resume", Result.FAILED), Map.entry("subs", Result.PASSED), Map.entry("dl", Result.PASSED),
                Map.entry("offline", Result.PASSED), Map.entry("wl", Result.PASSED), Map.entry("rent", Result.SKIPPED),
                Map.entry("rating", Result.PASSED)));
        close(r1);

        TestRun r2 = run(p, "Player 2.0 – Smoke", "6.0.0-beta2", LocalDate.now().plusDays(2), owner,
                "New player engine: playback, subtitles and adaptive quality.",
                pick(c, "play", "resume", "skipintro", "nextep", "abr", "hdr", "subs", "audio", "limit"),
                List.of(priya, arjun));
        record(r2, Map.of("play", Result.PASSED, "resume", Result.PASSED, "skipintro", Result.FAILED,
                "abr", Result.BLOCKED, "subs", Result.PASSED));

        run(p, "Downloads beta", "6.0.0-beta2", LocalDate.now().plusDays(7), neha,
                "Offline viewing on Android and iOS.", pick(c, "dl", "offline", "expiry", "wifi"),
                List.of(arjun));
    }

    // ------------------------------------------------------------------ builders

    private Project project(String key, String name, String description) {
        Project p = projects.save(new Project(key, name, description, owner.getId()));
        member(p, owner, Role.TEST_MANAGER);
        return p;
    }

    private void member(Project p, AppUser u, Role role) {
        members.save(new ProjectMember(p.getId(), u.getId(), role));
    }

    private TestModule module(Project p, Long parentId, String name, String description) {
        return modules.save(new TestModule(p.getId(), parentId, name, description));
    }

    /** steps: "action | expected" */
    private TestCase tc(Project p, TestModule m, String title, String pre, Priority prio, String type,
                        List<String> tagNames, String... steps) {
        TestCase c = new TestCase(p.getId(), m.getId(), p.nextCaseNumber(), owner.getId());
        c.setTitle(title);
        c.setPreconditions(pre);
        c.setPriority(prio);
        c.setType(type);
        List<Step> list = new ArrayList<>();
        for (String s : steps) {
            String[] parts = s.split("\\|", 2);
            list.add(new Step(parts[0].trim(), parts.length > 1 ? parts[1].trim() : ""));
        }
        c.setSteps(list);
        for (String t : tagNames) {
            c.getTags().add(tags.findByProjectIdAndName(p.getId(), t).orElseGet(() -> tags.save(new Tag(p.getId(), t))));
        }
        c = cases.save(c);
        versions.save(new TestCaseVersion(c, owner.getId()));
        return c;
    }

    private static Map<String, TestCase> pick(Map<String, TestCase> all, String... keys) {
        Map<String, TestCase> out = new LinkedHashMap<>();
        for (String k : keys) out.put(k, Objects.requireNonNull(all.get(k), k));
        return out;
    }

    // run -> (sample key -> item), to record results by key
    private final Map<Long, Map<String, TestRunItem>> runItems = new HashMap<>();

    private TestRun run(Project p, String name, String build, LocalDate due, AppUser createdBy, String description,
                        Map<String, TestCase> picked, List<AppUser> people) {
        TestRun r = new TestRun(p.getId(), name, createdBy.getId());
        r.setBuild(build);
        r.setDueDate(due);
        r.setDescription(description);
        r = runs.save(r);
        for (AppUser u : people) team.save(new TestRunMember(r.getId(), u.getId()));
        Map<String, TestRunItem> byKey = new LinkedHashMap<>();
        int i = 0;
        for (var e : picked.entrySet()) {
            TestRunItem it = new TestRunItem(r.getId(), e.getValue().getId(), e.getValue().getVersion());
            it.setAssigneeId(people.get(i++ % people.size()).getId()); // split evenly
            byKey.put(e.getKey(), items.save(it));
        }
        runItems.put(r.getId(), byKey);
        return r;
    }

    private static final Map<Result, String> COMMENTS = Map.of(
            Result.FAILED, "Doesn't match the expected result: see screenshot in the bug.",
            Result.BLOCKED, "Staging environment is down for this flow.",
            Result.RETEST, "Fix deployed to staging, needs another pass.",
            Result.SKIPPED, "Out of scope for this cycle.");

    private void record(TestRun r, Map<String, Result> results) {
        Map<String, TestRunItem> byKey = runItems.get(r.getId());
        results.forEach((key, res) -> {
            TestRunItem it = byKey.get(key);
            String bug = res == Result.FAILED ? "https://example.com/bugs/" + (1000 + it.getId()) : null;
            // the assignee runs their own case
            it.record(res, COMMENTS.get(res), bug, it.getAssigneeId());
            items.save(it);
            history.save(new TestRunItemHistory(it));
        });
        if (!results.isEmpty()) r.setStatus(RunStatus.IN_PROGRESS);
    }

    private void close(TestRun r) {
        r.setStatus(RunStatus.COMPLETED);
        r.setClosedAt(Instant.now());
    }
}
