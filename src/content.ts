// ------------------------------
// CONSTANT SELECTORS VARIABLES
// ------------------------------
const VIDEOS_LIST_SELECTORS = [
  ".reel-video-in-sequence",
  ".reel-video-in-sequence-new",
];
const CURRENT_SHORT_SELECTOR =
  "ytd-reel-video-renderer, ytd-reel-video-renderer-cow";
// Newer Youtube layout: one slide that is reused for every short, inside a carousel
const SHORTS_CAROUSEL_SELECTOR = "ytd-shorts-carousel";
const LIKE_BUTTON_SELECTOR =
  "like-button-view-model > toggle-button-view-model > button-view-model > label > button";
const DISLIKE_BUTTON_SELECTOR =
  "dislike-button-view-model > toggle-button-view-model > button-view-model > label > button";
const COMMENTS_SELECTORS = [
  'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-comments-section"]',
  '#title-text[title="Comments"]',
];
// Like and comment counts are read from the action bar of the short itself.
// (The description panel "factoids" are shared by all shorts and update late.)
const LIKES_COUNT_SELECTORS = [
  "reel-action-bar-view-model like-button-view-model",
  "like-button-view-model",
  "#like-button",
];
const COMMENTS_COUNT_SELECTORS = [
  "reel-action-bar-view-model > button-view-model:nth-of-type(1)",
  "#comments-button > ytd-button-renderer > yt-button-shape > label > div > span",
];
// Description panel (document wide, only used for the view count)
const FACTOID_LIKES_SELECTOR =
  "#factoids > factoid-renderer:nth-child(1) > div > span.ytwFactoidRendererValue > span";
const VIEW_COUNT_SELECTOR =
  "#factoids > view-count-factoid-renderer > factoid-renderer > div > span.ytwFactoidRendererValue > span";
const VIEW_COUNT_LABEL_SELECTOR =
  "#factoids > view-count-factoid-renderer > factoid-renderer > div";
const FACTOIDS_SELECTOR = "#factoids .ytwFactoidRendererFactoid";
const SHORT_TITLE_SELECTOR = "yt-shorts-video-title-view-model";
const DESCRIPTION_TAGS_SELECTORS = [
  "yt-shorts-video-title-view-model a[href*='/hashtag/']",
  "#title > yt-formatted-string > a",
];
const AUTHOUR_NAME_SELECTOR =
  "yt-reel-metapanel-view-model yt-reel-channel-bar-view-model > span > a";

const AUTHOR_SUBSCRIBE_BUTTON_SELECTOR =
  "yt-subscribe-button-view-model > yt-animated-action > div > div > button > div";
const AUTHOR_SUBSCRIBE_JOIN_BUTTON_SELECTOR =
  "yt-reel-channel-bar-view-model button-view-model > button > div";
const AUTHOR_CHANNEL_BAR_BUTTONS_SELECTOR =
  "yt-reel-channel-bar-view-model button";

const SPONSERED_REEL_SELECTOR = "ad-badge-view-model";
const SPONSERED_REEL_INFO_SELECTOR = "reels-ad-metadata-view-model";

const NEXT_BUTTON_SELECTOR =
  "#navigation-button-down > ytd-button-renderer > yt-button-shape > button";
const PREVIOUS_BUTTON_SELECTOR =
  "#navigation-button-up > ytd-button-renderer > yt-button-shape > button";

// ------------------------------
// APP VARIABLES
// ------------------------------
let shortCutToggleKeys = [];
let shortCutInteractKeys = [];
let scrollOnCommentsCheck = false;
let scrollDirection = 1;
let amountOfPlays = 0;
let amountOfPlaysToSkip = 1;
let filterMinLength = "none";
let filterMaxLength = "none";
let filterMinViews = "none";
let filterMaxViews = "none";
let filterMinLikes = "none";
let filterMaxLikes = "none";
let filterMinComments = "none";
let filterMaxComments = "none";
let blockedCreators = [];
let whitelistedCreators = [];
let whitelistSubscriptions = false;
let blockedTags = [];
let scrollOnNoTags = false;
let additionalScrollDelay = 0;
let pauseDuringScrollDelay = false;

// ------------------------------
// STATE VARIABLES
// ------------------------------
let currentShortId = null;
// Youtube reuses the overlay of the previous short for a moment after scrolling,
// these keep track of what was last shown so stale data is never used for filters.
let lastSeenSignature = "";
let lastFactoidSignature = "";
let metaDataResolvedForShortId: number | string | null = null;
let currentVideoElement = null;
let applicationIsOn = false;
let scrollTimeout: any;

const MAX_RETRIES = 15;
const RETRY_DELAY_MS = 500;
const META_POLL_DELAY_MS = 250;
const META_MAX_WAIT_MS = 7500;
const VIEW_COUNT_MAX_WAIT_MS = 3000;
const SAME_AD_MAX_WAIT_MS = 2500;

// ------------------------------
// MAIN FUNCTIONS
// ------------------------------
function startAutoScrolling() {
  if (!applicationIsOn) {
    applicationIsOn = true;
    amountOfPlays = 0;
    currentShortId = null;
    currentVideoElement = null;
  }
  checkForNewShort();
}

function stopAutoScrolling() {
  applicationIsOn = false;
  amountOfPlays = 0;
  if (currentVideoElement) {
    // Adds back the loop attribute to the video element
    currentVideoElement.setAttribute("loop", "true");
    currentVideoElement.removeEventListener("ended", shortEnded);
    currentVideoElement._hasEndEvent = false;
  }
}

async function checkForNewShort() {
  if (!applicationIsOn || !isShortsPage()) return;
  const currentShort = findShortContainer();
  if (!currentShort) return;

  // Checks if the current short is the same as the last one
  const currentShortKey = getShortKey(currentShort);
  if (currentShortKey == null) return; // Page is still changing to the next short
  if (currentShortKey != currentShortId) {
    // Prevent scrolling from previous short ending
    if (scrollTimeout) clearTimeout(scrollTimeout);

    // Remove event listener from the previous video element
    const previousShort = currentVideoElement;
    if (previousShort) {
      previousShort.removeEventListener("ended", shortEnded);
      previousShort._hasEndEvent = false;
    }

    // Set the new current short id and video element
    currentShortId = currentShortKey;
    const shortId = currentShortId;
    // Taken before any waiting, so it is still what the previous short showed
    const staleSignature = lastSeenSignature;
    currentVideoElement = currentShort.querySelector("video");

    // Looping check if the current short has a video element
    currentVideoElement = await waitForVideoElement(
      currentShort,
      currentShortId
    );

    // The user (or the extension) moved on while waiting
    if (currentShortId !== shortId) return;

    if (!currentVideoElement) {
      // If the video element is not found, scroll to the next short
      let prevShortId = currentShortId;
      currentShortId = null;
      console.log(
        "[Auto Youtube Shorts Scroller] Video element not found, scrolling to next short..."
      );
      return scrollToNextShort(prevShortId);
    }

    // Log the current short id
    console.log(
      "[Auto Youtube Shorts Scroller] Current ID of Short: ",
      currentShortId
    );

    // Add event listener to the current video element

    console.log(
      "[Auto Youtube Shorts Scroller] Adding event listener to video element...",
      currentVideoElement
    );

    currentVideoElement.addEventListener("ended", shortEnded);
    currentVideoElement._hasEndEvent = true;

    // Check if the current short has metadata, with check to see if metadata shows it's an ad.
    const metaDataInformation = await waitForAllMetadata(
      currentShort,
      staleSignature
    );
    if (currentShortId === shortId) metaDataResolvedForShortId = shortId;
    if (currentShortId !== shortId) return; // Short changed while waiting
    if (metaDataInformation.isAd) {
      console.log(
        "[Auto Youtube Shorts Scroller] Ad detected, scrolling to next short..."
      );
      return scrollToNextShort(shortId, false);
    }

    if (metaDataInformation.metaDataLoaded) {
      const isValidShort = await checkShortValidity(currentShort);
      if (currentShortId !== shortId) return; // Short changed while waiting
      if (!isValidShort) {
        console.log(
          "[Auto Youtube Shorts Scroller] Short doesn't meet the filter settings, scrolling to next short..."
        );
        return scrollToNextShort(shortId, true);
      }
    }

    // if paused for some reason, try and play the video
    if (currentVideoElement.paused && applicationIsOn) {
      try {
        await currentVideoElement.play();
      } catch {}
    }
  } else if (metaDataResolvedForShortId === currentShortId) {
    // Remember what the current short shows, to detect stale data on the next one
    const metaData = readShortMetaData(currentShort);
    if (metaData.isLoaded || metaData.isAd) {
      lastSeenSignature = metaData.signature;
      const factoidSignature = getFactoidSignature();
      if (factoidSignature) lastFactoidSignature = factoidSignature;
    }
  }

  // Force removal of the loop attribute if it exists
  if (currentVideoElement?.hasAttribute("loop") && applicationIsOn) {
    currentVideoElement.removeAttribute("loop");
  }
}

function shortEnded(e: Event) {
  e.preventDefault();
  if (!applicationIsOn) return stopAutoScrolling();
  console.log(
    "[Auto Youtube Shorts Scroller] Short ended, scrolling to next short..."
  );
  amountOfPlays++;

  // Checks amount of plays to skip the short
  if (amountOfPlays >= amountOfPlaysToSkip) {
    // If its same or exceeded the amount of plays, scroll to the next short
    amountOfPlays = 0;
    scrollToNextShort(currentShortId);
  } else {
    // Otherwise, play the video again
    currentVideoElement.play();
  }
}

async function scrollToNextShort(
  prevShortId: number | string = null,
  useDelayAndCheckComments = true
) {
  if (!applicationIsOn) return stopAutoScrolling();

  const comments = document.querySelector(COMMENTS_SELECTORS[0]);
  const commentSecondarySelector = document.querySelector(
    COMMENTS_SELECTORS[1]
  );
  const isCommentsOpen = () => {
    const visibilityAttr1OfComments = comments?.attributes["VISIBILITY"]?.value;
    const hasPanelContentVisible =
      comments
        ?.querySelector("[panel-target-id='engagement-panel-comments-section']")
        ?.hasAttribute("panel-content-visible") === true;

    const isInView =
      commentSecondarySelector &&
      (() => {
        const rect = commentSecondarySelector.getBoundingClientRect();
        return rect.top < window.innerHeight && rect.bottom > 0;
      })();

    logCommentsVisibility(
      visibilityAttr1OfComments,
      isInView,
      hasPanelContentVisible
    );

    return (
      visibilityAttr1OfComments === "ENGAGEMENT_PANEL_VISIBILITY_EXPANDED" ||
      isInView === true ||
      hasPanelContentVisible
    );
  };

  // Check if comments is open, and settings are set to scroll on comments
  if (comments && useDelayAndCheckComments) {
    if (isCommentsOpen() && !scrollOnCommentsCheck) {
      useDelayAndCheckComments = false; // If the comments are open, don't wait for the additional scroll delay when scrolling
      // If the comments are open, wait till they are closed (if the setting is set to scroll on comments)
      while (
        isCommentsOpen() && // Waits till the comments are closed
        !scrollOnCommentsCheck && // Stops if the setting is changed
        prevShortId == currentShortId // Stops if the short changes
      ) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
  }

  if (scrollTimeout) clearTimeout(scrollTimeout);
  if (
    additionalScrollDelay > 0 &&
    useDelayAndCheckComments &&
    !pauseDuringScrollDelay
  )
    // If the additional scroll delay is set, wait for it, and allow loop while delaying
    // (Unless the setting to stay on the last frame during the delay is on)
    currentVideoElement?.play();
  scrollTimeout = setTimeout(
    async () => {
      if (prevShortId != null && currentShortId != prevShortId) return; // If the short changed, don't scroll

      const nextShortContainer = await waitForNextShort();
      if (nextShortContainer == null && isShortsPage())
        return window.location.reload(); // If no next short is found, reload the page (Last resort)

      // If next short container is found, remove the current video element end event listener
      if (currentVideoElement) {
        currentVideoElement.removeEventListener("ended", shortEnded);
        currentVideoElement._hasEndEvent = false;
      }

      // Use Youtube's own next/previous button when possible, so Youtube handles
      // the scroll and the player change itself (same as pressing the arrow keys)
      const navigationButton = document.querySelector(
        scrollDirection === 1 ? NEXT_BUTTON_SELECTOR : PREVIOUS_BUTTON_SELECTOR
      ) as HTMLButtonElement;
      if (
        navigationButton &&
        !navigationButton.disabled &&
        navigationButton.getAttribute("aria-disabled") !== "true"
      ) {
        navigationButton.click();
      } else if (isCarouselLayout()) {
        // The carousel has no container of the next short to scroll to, scroll it one page
        const carousel = document.querySelector(
          SHORTS_CAROUSEL_SELECTOR
        ) as HTMLElement;
        carousel?.scrollBy({
          top: scrollDirection * carousel.clientHeight,
          behavior: "smooth",
        });
      } else {
        // Otherwise scroll to the next short container
        nextShortContainer.scrollIntoView({
          behavior: "smooth",
          block: "nearest",
          inline: "start",
        });
      }
      // Then check the new short
      checkForNewShort();
    },
    // Sets the additional scroll delay from settings
    useDelayAndCheckComments ? additionalScrollDelay : 0
  );
}

// In the carousel layout the short container has no number as id and is reused for every short
function isCarouselLayout() {
  return !!document.querySelector(SHORTS_CAROUSEL_SELECTOR);
}

// What identifies the short that is shown:
// the number of its container, or the video id from the url in the carousel layout.
function getShortKey(short: HTMLElement | null): number | string | null {
  if (!short) return null;
  const containerNumber = parseInt(short.id);
  if (!isNaN(containerNumber)) return containerNumber;
  const videoId = window.location.pathname.match(/\/shorts\/([^/?#]+)/)?.[1];
  return videoId || null;
}

function findShortContainer(id = null) {
  let shorts = [] as HTMLDivElement[];

  // Finds the short container by the selector (Incase of updates)
  for (let i = 0; i < VIDEOS_LIST_SELECTORS.length; i++) {
    const shortList = [
      ...document.querySelectorAll(VIDEOS_LIST_SELECTORS[i]),
    ] as HTMLDivElement[];
    if (shortList.length > 0) {
      shorts = [...shortList];
      break;
    }
  }

  // Carousel layout: there is only the one reused slide
  if (shorts.length > 0 && isCarouselLayout()) {
    return (
      shorts.find((short) => short.querySelector("video")) ||
      (shorts[0] as HTMLDivElement)
    );
  }

  // If an id is provided, find the short with that id
  if (id != null) {
    if (shorts.length === 0)
      return document.getElementById(id) as HTMLDivElement; // Short container should always contain id of the short order.
    const short = shorts.find((short) => short.id == id.toString());
    if (short) return short as HTMLDivElement;
  }
  // If no shorts are found, return the first short with the id of 0
  if (shorts.length === 0)
    return document.getElementById(currentShortId || 0) as HTMLDivElement;
  // If no id is provided, find the first short with the is-active attribute
  // If id is provided, return short with id index from shorts list selector
  const short =
    id > 1
      ? (shorts[id] as HTMLDivElement)
      : ((shorts.find(
          (short) =>
            // Active short either has the is-active attribute or a hydrated HTML of short.
            short.querySelector("#player") ||
            short.hasAttribute("is-active") ||
            short.querySelector(CURRENT_SHORT_SELECTOR) ||
            short.querySelector("[is-active]")
        ) ||
          shorts[0]) /*If no short found, return first short */ as HTMLDivElement);
  return short;
}

async function waitForNextShort(retries = 5, delay = 500) {
  if (!isShortsPage()) return null;
  for (let i = 0; i < retries; i++) {
    // Find the next short container
    const nextShort = isCarouselLayout()
      ? findShortContainer()
      : findShortContainer(currentShortId + scrollDirection);
    if (nextShort) return nextShort;

    // If none found, little slight screen shake to trigger hydration of new shorts
    window.scrollBy(0, 100);
    await new Promise((r) => setTimeout(r, delay));
    window.scrollBy(0, -100);
    await new Promise((r) => setTimeout(r, delay));
  }

  console.log(
    "[Auto Youtube Shorts Scroller] The next short has not loaded in, reloading page..."
  );
  return null;
}

async function checkShortValidity(currentShort: HTMLDivElement) {
  if (!currentShort) return true;
  const videoLength = currentVideoElement?.duration;
  const metaData = readShortMetaData(currentShort);
  const creatorName = metaData.creatorName;
  const tags = metaData.tags;
  // null means the count isn't shown (hidden likes, comments turned off), those filters are then ignored
  const likeCount = parseCount(metaData.likeText);
  const commentCount = parseCount(metaData.commentText);
  // Only wait for the description panel if a view filter is actually set
  const viewCount =
    filterMinViews !== "none" || filterMaxViews !== "none"
      ? await waitForViewCount(metaData.likeText)
      : null;

  const subscribeButton = currentShort.querySelector(
    AUTHOR_SUBSCRIBE_BUTTON_SELECTOR
  );
  const joinButton = currentShort.querySelector(
    AUTHOR_SUBSCRIBE_JOIN_BUTTON_SELECTOR
  );
  const channelBarButtons = [
    ...currentShort.querySelectorAll(AUTHOR_CHANNEL_BAR_BUTTONS_SELECTOR),
  ] as HTMLElement[];
  const isSubscribed =
    !!subscribeButton?.innerHTML.toLowerCase().includes("subscribed") ||
    !!joinButton?.innerHTML.toLowerCase().includes("join") ||
    channelBarButtons.some((button) =>
      /subscribed|unsubscribe|join/i.test(
        `${button.innerText} ${button.getAttribute("aria-label") || ""}`
      )
    );

  console.log("[Auto Youtube Shorts Scroller] Filters:", {
    filters: [
      { videoLength, filterMinLength, filterMaxLength },
      { viewCount, filterMinViews, filterMaxViews },
      { likeCount, filterMinLikes, filterMaxLikes },
      { commentCount, filterMinComments, filterMaxComments },
      { tags },
      { creatorName },
      { blockedTags },
      { blockedCreators },
      { whitelistedCreators },
      {
        whitelistSubscriptions,
        isSubscribed: isSubscribed,
      },
      {
        isSponsered: !!currentShort.querySelector(SPONSERED_REEL_SELECTOR),
      },
    ],
  });

  if (!creatorName) return true; // If creator name is not found, return true to avoid false blocking

  // Ignores all checks if whitelisted creator
  if (whitelistedCreators.length > 0) {
    const creator = creatorName.toLowerCase();
    if (
      whitelistedCreators.map((cr) => cr.toLowerCase()).includes(creator) ||
      whitelistedCreators
        .map((cr) => cr.toLowerCase())
        .includes(creator.replace("@", ""))
    ) {
      return true;
    }
  }

  // Ignores all checks if whitelisted by subscription
  if (whitelistSubscriptions && isSubscribed) {
    return true;
  }

  if (!checkValidVideoLength(videoLength)) return false;
  if (viewCount != null && !checkValidViewCount(viewCount)) return false;
  if (likeCount != null && !checkValidLikeCount(likeCount)) return false;
  if (commentCount != null && !checkValidCommentCount(commentCount))
    return false;
  if (!checkValidTags(tags)) return false;
  if (!checkValidCreator(creatorName)) return false;

  function checkValidVideoLength(videoLength: number) {
    if (filterMinLength !== "none" && videoLength < parseInt(filterMinLength))
      return false;
    if (filterMaxLength !== "none" && videoLength > parseInt(filterMaxLength))
      return false;
    return true;
  }

  function checkValidViewCount(viewNum: number) {
    const filterMinViewsParsed = parseTextToNumber(filterMinViews);
    const filterMaxViewsParsed = parseTextToNumber(filterMaxViews);
    if (filterMinViews !== "none" && viewNum < filterMinViewsParsed)
      return false;
    if (filterMaxViews !== "none" && viewNum > filterMaxViewsParsed)
      return false;
    return true;
  }

  function checkValidLikeCount(likeNum: number) {
    const filterMinLikesParsed = parseTextToNumber(filterMinLikes);
    const filterMaxLikesParsed = parseTextToNumber(filterMaxLikes);
    if (filterMinLikes !== "none" && likeNum < filterMinLikesParsed)
      return false;
    if (filterMaxLikes !== "none" && likeNum > filterMaxLikesParsed)
      return false;
    return true;
  }

  function checkValidCommentCount(commentNum: number) {
    const filterMinCommentsParsed = parseTextToNumber(filterMinComments);
    const filterMaxCommentsParsed = parseTextToNumber(filterMaxComments);

    if (filterMinComments !== "none" && commentNum < filterMinCommentsParsed)
      return false;
    if (filterMaxComments !== "none" && commentNum > filterMaxCommentsParsed)
      return false;
    return true;
  }

  function checkValidTags(tags: string[]) {
    if (tags.length === 0 && scrollOnNoTags) return false;
    for (let i = 0; i < tags.length; i++) {
      const tag = tags[i].toLowerCase();
      if (
        blockedTags.map((bTag) => bTag.toLowerCase()).includes(tag) ||
        blockedTags
          .map((bTag) => bTag.toLowerCase())
          .includes(tag.replace("#", ""))
      )
        return false;
    }
    return true;
  }

  function checkValidCreator(creatorName: string) {
    const creator = creatorName.toLowerCase();
    if (
      blockedCreators.map((cr) => cr.toLowerCase()).includes(creator) ||
      blockedCreators
        .map((cr) => cr.toLowerCase())
        .includes(creator.replace("@", ""))
    )
      return false;
    return true;
  }

  // If all checks pass, return true
  return true;
}

function checkIfShortIsSponsered(currentShort: HTMLDivElement) {}

async function waitForVideoElement(
  currentShort: HTMLElement,
  currentShortId: number | string
): Promise<HTMLVideoElement | null> {
  let tries = 0;
  let video: HTMLVideoElement | null = currentShort.querySelector("video");

  while (!video && currentShort.querySelector(CURRENT_SHORT_SELECTOR)) {
    if (tries > MAX_RETRIES) {
      console.log(
        "[Auto Youtube Shorts Scroller] Video element not found, scrolling to next short..."
      );

      const prevShortId = currentShortId;
      currentShortId = null;

      await scrollToNextShort(prevShortId);
      return null;
    }

    await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    video = currentShort.querySelector("video");
    tries++;
  }

  return video;
}
async function waitForAllMetadata(
  currentShort: HTMLElement,
  // What the previous short showed. Youtube keeps showing it on the new short for a moment.
  staleSignature: string
): Promise<{ isAd: boolean; metaDataLoaded: boolean }> {
  const shortId = currentShortId;
  const startedAt = Date.now();
  let previousRead = "";

  while (Date.now() - startedAt < META_MAX_WAIT_MS) {
    if (currentShortId !== shortId)
      return { isAd: false, metaDataLoaded: false }; // Short changed

    const metaData = readShortMetaData(currentShort);
    const isDifferentFromPrevious = metaData.signature !== staleSignature;
    // Needs the same result twice in a row, so half updated data isn't used
    const isStable = metaData.signature === previousRead;

    if (isDifferentFromPrevious && isStable) {
      // Ad check, only once the overlay belongs to this short.
      // (The badge of a previous ad is still shown on the next short for a moment)
      if (metaData.isAd) {
        lastSeenSignature = metaData.signature;
        return { isAd: true, metaDataLoaded: false };
      }
      if (metaData.isLoaded) {
        lastSeenSignature = metaData.signature;
        return { isAd: false, metaDataLoaded: true };
      }
    }

    // The exact same ad twice in a row never looks different, so don't wait long for it
    if (
      metaData.isAd &&
      isStable &&
      Date.now() - startedAt > SAME_AD_MAX_WAIT_MS
    ) {
      return { isAd: true, metaDataLoaded: false };
    }

    previousRead = metaData.signature;
    await new Promise((r) => setTimeout(r, META_POLL_DELAY_MS));
  }

  console.log(
    "[Auto Youtube Shorts Scroller] Metadata failed to hydrate properly, some filters may not work for this short."
  );
  return { isAd: false, metaDataLoaded: false };
}

// ------------------------------
// INITIATION AND SETTINGS FETCH
// ------------------------------
(function initiate() {
  browser.storage.local.get(["applicationIsOn"]).then((result) => {
    if (result["applicationIsOn"] == null) return startAutoScrolling();
    if (result["applicationIsOn"]) startAutoScrolling();
  });

  checkForNewShort();
  checkApplicationState();

  setInterval(checkForNewShort, RETRY_DELAY_MS);

  function checkApplicationState() {
    browser.storage.local.get(["applicationIsOn"]).then((result) => {
      if (applicationIsOn && result["applicationIsOn"] === false) {
        stopAutoScrolling();
      } else if (result["applicationIsOn"] === true) {
        startAutoScrolling();
      }
    });
  }

  (function onApplicationChange() {
    browser.storage.local.onChanged.addListener((changes) => {
      if (changes["applicationIsOn"]?.newValue) {
        startAutoScrolling();
      } else if (changes["applicationIsOn"]?.newValue === false) {
        stopAutoScrolling();
      }
    });
  })();

  (function getAllSettings() {
    browser.storage.local.get(
      [
        "shortCutKeys",
        "shortCutInteractKeys",
        "scrollDirection",
        "amountOfPlaysToSkip",
        "filterByMinLength",
        "filterByMaxLength",
        "filterByMinViews",
        "filterByMaxViews",
        "filterByMinLikes",
        "filterByMaxLikes",
        "filterByMinComments",
        "filterByMaxComments",
        "filteredAuthors",
        "filteredTags",
        "scrollOnComments",
        "scrollOnNoTags",
        "whitelistedAuthors",
        "whitelistSubscriptions",
        "additionalScrollDelay",
        "pauseDuringScrollDelay",
      ],
  ).then((result) => {
        console.log("[Auto Youtube Shorts Scroller]", {
          AutoYTScrollerSettings: result,
        });
        if (result["shortCutKeys"])
          shortCutToggleKeys = [...result["shortCutKeys"]];
        if (result["shortCutInteractKeys"])
          shortCutInteractKeys = [...result["shortCutInteractKeys"]];
        if (result["scrollDirection"]) {
          if (result["scrollDirection"] === "up") scrollDirection = -1;
          else scrollDirection = 1;
        }
        if (result["amountOfPlaysToSkip"])
          amountOfPlaysToSkip = result["amountOfPlaysToSkip"];
        if (result["scrollOnComments"])
          scrollOnCommentsCheck = result["scrollOnComments"];
        if (result["filterByMinLength"])
          filterMinLength = result["filterByMinLength"];
        if (result["filterByMaxLength"])
          filterMaxLength = result["filterByMaxLength"];
        if (result["filterByMinViews"])
          filterMinViews = result["filterByMinViews"];
        if (result["filterByMaxViews"])
          filterMaxViews = result["filterByMaxViews"];
        if (result["filterByMinLikes"])
          filterMinLikes = result["filterByMinLikes"];
        if (result["filterByMaxLikes"])
          filterMaxLikes = result["filterByMaxLikes"];
        if (result["filterByMinComments"])
          filterMinComments = result["filterByMinComments"];
        if (result["filterByMaxComments"])
          filterMaxComments = result["filterByMaxComments"];
        if (result["filteredAuthors"])
          blockedCreators = [...result["filteredAuthors"]];
        if (result["filteredTags"]) blockedTags = [...result["filteredTags"]];
        if (result["whitelistedAuthors"])
          whitelistedCreators = [...result["whitelistedAuthors"]];
        if (result["whitelistSubscriptions"])
          whitelistSubscriptions = result["whitelistSubscriptions"];
        if (result["scrollOnNoTags"]) scrollOnNoTags = result["scrollOnNoTags"];
        if (result["additionalScrollDelay"])
          additionalScrollDelay = result["additionalScrollDelay"];
        if (result["pauseDuringScrollDelay"])
          pauseDuringScrollDelay = result["pauseDuringScrollDelay"];

        shortCutListener();
      }
    );
    browser.storage.onChanged.addListener(async (result) => {
      let newShortCutKeys = result["shortCutKeys"]?.newValue;
      if (newShortCutKeys != undefined) {
        shortCutToggleKeys = [...newShortCutKeys];
      }
      let newShortCutInteractKeys = result["shortCutInteractKeys"]?.newValue;
      if (newShortCutInteractKeys != undefined) {
        shortCutInteractKeys = [...newShortCutInteractKeys];
      }
      let newScrollDirection = result["scrollDirection"]?.newValue;
      if (newScrollDirection != undefined) {
        if (newScrollDirection === "up") scrollDirection = -1;
        else scrollDirection = 1;
      }
      let newAmountOfPlaysToSkip = result["amountOfPlaysToSkip"]?.newValue;
      if (newAmountOfPlaysToSkip) {
        amountOfPlaysToSkip = newAmountOfPlaysToSkip;
      }
      let newScrollOnComments = result["scrollOnComments"]?.newValue;
      if (newScrollOnComments !== undefined) {
        scrollOnCommentsCheck = newScrollOnComments;
      }
      let newFilterMinLength = result["filterByMinLength"]?.newValue;
      if (newFilterMinLength != undefined) {
        filterMinLength = newFilterMinLength;
      }
      let newFilterMaxLength = result["filterByMaxLength"]?.newValue;
      if (newFilterMaxLength != undefined) {
        filterMaxLength = newFilterMaxLength;
      }
      let newFilterMinViews = result["filterByMinViews"]?.newValue;
      if (newFilterMinViews != undefined) {
        filterMinViews = newFilterMinViews;
      }
      let newFilterMaxViews = result["filterByMaxViews"]?.newValue;
      if (newFilterMaxViews != undefined) {
        filterMaxViews = newFilterMaxViews;
      }
      let newFilterMinLikes = result["filterByMinLikes"]?.newValue;
      if (newFilterMinLikes != undefined) {
        filterMinLikes = newFilterMinLikes;
      }
      let newFilterMaxLikes = result["filterByMaxLikes"]?.newValue;
      if (newFilterMaxLikes != undefined) {
        filterMaxLikes = newFilterMaxLikes;
      }
      let newFilterMinComments = result["filterByMinComments"]?.newValue;
      if (newFilterMinComments != undefined) {
        filterMinComments = newFilterMinComments;
      }
      let newFilterMaxComments = result["filterByMaxComments"]?.newValue;
      if (newFilterMaxComments != undefined) {
        filterMaxComments = newFilterMaxComments;
      }
      let newBlockedCreators = result["filteredAuthors"]?.newValue;
      if (newBlockedCreators != undefined) {
        blockedCreators = [...newBlockedCreators];
      }
      let newBlockedTags = result["filteredTags"]?.newValue;
      if (newBlockedTags != undefined) {
        blockedTags = [...result["filteredTags"]?.newValue];
      }
      let newWhiteListedCreators = result["whitelistedAuthors"]?.newValue;
      if (newWhiteListedCreators != undefined) {
        whitelistedCreators = [...newWhiteListedCreators];
      }
      let newWhitelistSubscriptions =
        result["whitelistSubscriptions"]?.newValue;
      if (newWhitelistSubscriptions !== undefined) {
        whitelistSubscriptions = newWhitelistSubscriptions;
      }
      let newScrollOnNoTags = result["scrollOnNoTags"]?.newValue;
      if (newScrollOnNoTags !== undefined) {
        scrollOnNoTags = newScrollOnNoTags;
      }
      let newAdditionalScrollDelay = result["additionalScrollDelay"]?.newValue;
      if (newAdditionalScrollDelay !== undefined) {
        additionalScrollDelay = newAdditionalScrollDelay;
      }
      let newPauseDuringScrollDelay =
        result["pauseDuringScrollDelay"]?.newValue;
      if (newPauseDuringScrollDelay !== undefined) {
        pauseDuringScrollDelay = newPauseDuringScrollDelay;
      }
      // Re-check the current short against the new settings
      if (
        !applicationIsOn ||
        currentShortId == null ||
        metaDataResolvedForShortId !== currentShortId
      )
        return;
      const shortId = currentShortId;
      const isValidShort = await checkShortValidity(findShortContainer());
      if (!isValidShort && currentShortId === shortId) {
        scrollToNextShort(shortId);
      }
    });
  })();
})();

function shortCutListener() {
  let pressedKeys = [];
  // Web Dev Simplifed Debounce
  function debounce(cb: Function, delay: number) {
    let timeout: number;

    return (...args: any) => {
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        cb(...args);
      }, delay);
    };
  }

  const checkKeys = (
    keysToCheck: string[],
    waitDebounce: boolean = true,
    delay: number = 700
  ): Promise<boolean> => {
    return new Promise((resolve) => {
      function debounceCB() {
        if (pressedKeys.length == keysToCheck.length) {
          let match = true;
          for (let i = 0; i < pressedKeys.length; i++) {
            if (pressedKeys[i] != keysToCheck[i]) {
              match = false;
              break;
            }
          }
          resolve(match);
        } else resolve(false);
      }
      if (waitDebounce) debounce(debounceCB, delay)();
      else debounceCB();
    });
  };

  document.addEventListener("keydown", async (e) => {
    if (!e.key) return;
    pressedKeys.push(e.key.toLowerCase());
    // Shortcut for toggle application on/off
    if (await checkKeys(shortCutToggleKeys)) {
      if (applicationIsOn) {
        stopAutoScrolling();
        await browser.storage.local.set({
          applicationIsOn: false,
        });
      } else {
        startAutoScrolling();
        await browser.storage.local.set({
          applicationIsOn: true,
        });
      }
    } else if (await checkKeys(shortCutInteractKeys, false)) {
      // Shortcut for like/dislike
      likeOrDislikeCurrentShort();
    }
    pressedKeys = [];
  });
}

function likeOrDislikeCurrentShort() {
  const currentShort = findShortContainer();
  if (!currentShort) return;
  const likeBtn = currentShort.querySelector(
    LIKE_BUTTON_SELECTOR
  ) as HTMLButtonElement;
  const dislikeBtn = currentShort.querySelector(
    DISLIKE_BUTTON_SELECTOR
  ) as HTMLButtonElement;

  if (
    likeBtn?.getAttribute("aria-pressed") === "true" ||
    dislikeBtn?.getAttribute("aria-pressed") === "true"
  ) {
    // Some layouts have no dislike button, then the like is removed instead
    (dislikeBtn || likeBtn)?.click();
  } else {
    likeBtn?.click();
  }
}

// Shortcuts set in Firefox (Manage Extension Shortcuts) come from the background script
browser.runtime.onMessage.addListener((message) => {
  if (message?.command === "like-dislike-short" && isShortsPage()) {
    likeOrDislikeCurrentShort();
  }
});

function isShortsPage() {
  let containsShortElements = false;

  const doesPageHaveAShort = document.querySelector(
    VIDEOS_LIST_SELECTORS.join(",")
  ) as HTMLDivElement;
  if (doesPageHaveAShort) containsShortElements = true;

  return containsShortElements;
}

function parseTextToNumber(text: string): number {
  text = text.trim().toLowerCase();

  if (text.endsWith("k")) {
    return parseFloat(text) * 1_000;
  }
  if (text.endsWith("m")) {
    return parseFloat(text) * 1_000_000;
  }
  if (text.endsWith("b")) {
    return parseFloat(text) * 1_000_000_000;
  }

  return parseInt(text.replace(/,/g, "")) || 0; // Handle normal numbers like "933"
}

// Parses a count shown by Youtube ("575", "8,306", "5.2k", "1.3m").
// Returns null if the text is not a number (e.g. "Like" when likes are hidden).
function parseCount(text: string | null | undefined): number | null {
  if (!text) return null;
  const cleaned = text.trim().toLowerCase().replace(/[\s,]/g, "");
  if (!/^\d+(\.\d+)?[kmb]?$/.test(cleaned)) return null;
  return parseTextToNumber(cleaned);
}

function queryFirst(root: ParentNode | null, selectors: string[]) {
  if (!root) return null;
  for (const selector of selectors) {
    const element = root.querySelector(selector) as HTMLElement;
    if (element) return element;
  }
  return null;
}

// Reads the information shown on the short itself (not the description panel)
function readShortMetaData(currentShort: HTMLElement | null) {
  const creatorName =
    (
      currentShort?.querySelector(AUTHOUR_NAME_SELECTOR) as HTMLElement
    )?.innerText?.trim() || "";
  const title =
    (
      currentShort?.querySelector(SHORT_TITLE_SELECTOR) as HTMLElement
    )?.innerText?.trim() || "";
  const likeText =
    queryFirst(currentShort, LIKES_COUNT_SELECTORS)?.innerText?.trim() || "";
  const commentText =
    queryFirst(currentShort, COMMENTS_COUNT_SELECTORS)?.innerText?.trim() || "";
  let tagElements: HTMLAnchorElement[] = [];
  for (const selector of DESCRIPTION_TAGS_SELECTORS) {
    tagElements = [
      ...((currentShort || document).querySelectorAll(
        selector
      ) as NodeListOf<HTMLAnchorElement>),
    ];
    if (tagElements.length > 0) break;
  }
  const tags = tagElements
    .map((tag) => tag.innerText.trim())
    .filter((tag) => tag.startsWith("#"));

  // The "Sponsored" badge of an ad also stays for a moment on the short after the ad
  const adBadge = currentShort?.querySelector(
    SPONSERED_REEL_SELECTOR
  ) as HTMLElement;
  const adText = adBadge
    ? (
        (adBadge.closest(SPONSERED_REEL_INFO_SELECTOR) ||
          adBadge.parentElement) as HTMLElement
      )?.innerText?.trim() || "ad"
    : "";

  return {
    creatorName,
    title,
    likeText,
    commentText,
    tags,
    hasAdBadge: !!adBadge,
    // An ad has the badge and no channel bar of a creator
    isAd: !!adBadge && creatorName.length === 0,
    isLoaded:
      !adBadge && creatorName.length > 0 && (likeText + commentText).length > 0,
    signature: [adText, creatorName, title, likeText, commentText].join("|"),
  };
}

function getFactoidSignature() {
  return [...document.querySelectorAll(FACTOIDS_SELECTOR)]
    .map((factoid) => factoid.getAttribute("aria-label") || "")
    .join("|");
}

// The view count only exists in the description panel, which updates later than the short.
// Waits until the panel shows the current short, returns null if it can't be confirmed.
async function waitForViewCount(likeText: string): Promise<number | null> {
  const startedAt = Date.now();
  const shortId = currentShortId;
  const normalise = (text: string) =>
    (text || "").trim().toLowerCase().replace(/\s/g, "");

  while (Date.now() - startedAt < VIEW_COUNT_MAX_WAIT_MS) {
    if (currentShortId !== shortId) return null;
    const factoidLikes = (
      document.querySelector(FACTOID_LIKES_SELECTOR) as HTMLElement
    )?.innerText;
    const factoidSignature = getFactoidSignature();
    // Panel is up to date when it shows the same likes as the short,
    // or (when likes are hidden) when it changed since the previous short
    const isInSync =
      parseCount(likeText) != null
        ? normalise(factoidLikes) === normalise(likeText)
        : factoidSignature.length > 0 &&
          factoidSignature !== lastFactoidSignature;

    if (isInSync) {
      lastFactoidSignature = factoidSignature;
      // The label has the full number ("4,518,419 views"), the text is shortened ("4.5m")
      const label =
        document
          .querySelector(VIEW_COUNT_LABEL_SELECTOR)
          ?.getAttribute("aria-label") || "";
      const fullNumber = label.match(/\d[\d,.\s]*\d|\d/)?.[0];
      if (fullNumber && !/[a-z]/i.test(label.replace(/views?/i, "").trim())) {
        const parsed = parseInt(fullNumber.replace(/[,.\s]/g, ""));
        if (!isNaN(parsed)) return parsed;
      }
      return parseCount(
        (document.querySelector(VIEW_COUNT_SELECTOR) as HTMLElement)?.innerText
      );
    }
    await new Promise((r) => setTimeout(r, META_POLL_DELAY_MS));
  }
  return null;
}

let lastCommentsVisibilityState = "";

const logCommentsVisibility = (
  visibilityAttr1OfComments: string | undefined,
  isInView: boolean,
  hasPanelContentVisible: boolean
) => {
  const state = JSON.stringify({
    visibilityAttr1OfComments,
    isInView,
    hasPanelContentVisible,
  });

  // Don't log if nothing changed
  if (state === lastCommentsVisibilityState) return;

  lastCommentsVisibilityState = state;

  console.log("[Auto Youtube Shorts Scroller] Comments visibility check:", {
    visibilityAttr1OfComments,
    isInView,
    hasPanelContentVisible,
  });
};
