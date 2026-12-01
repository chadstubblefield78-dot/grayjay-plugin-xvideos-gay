const PLATFORM = "XVideos";
const BASE_URL = "https://xvideos.com";
const HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": "https://xvideos.com/gay",
    "Cookie": "age_verified=1; version=gay"
};

let config = {};

source.enable = function (conf) {
    config = conf ?? {};
};

source.getHome = function () {
    return getVideos(`${BASE_URL}/gay`, 1);
};

source.search = function (query, type, order, filters) {
    const encodedQuery = encodeURIComponent(query);
    return getVideos(`${BASE_URL}/?k=${encodedQuery}&typef=gay`, 1);
};

source.getSearchCapabilities = function () {
    return {
        types: [Type.Feed.Mixed],
        sorts: [Type.Order.Chronological],
        filters: []
    };
};

source.isContentDetailsUrl = function (url) {
    return /xvideos\.com\/video/i.test(url);
};

source.getContentDetails = function (url) {
    let cleanUrl = url.replace(/\/$/, "");
    if (/\/video\.[a-z0-9]+$/i.test(cleanUrl)) {
        cleanUrl = cleanUrl + "/_";
    }

    const resp = http.GET(cleanUrl, HEADERS);
    if (!resp.isOk) {
        throw new ScriptException(`Failed to load video page (${resp.code}) for ${cleanUrl}`);
    }

    const html = resp.body;

    const titleMatch = html.match(/setVideoTitle\(['"](.+?)['"]\)/);
    const title = titleMatch ? decodeEntities(titleMatch.slice(1, 2).join("")) : "Untitled Video";

    const hlsMatch = html.match(/setVideoHLS\(['"](.+?)['"]\)/);
    const highMatch = html.match(/setVideoUrlHigh\(['"](.+?)['"]\)/);
    const lowMatch = html.match(/setVideoUrlLow\(['"](.+?)['"]\)/);

    const sources = [];
    if (hlsMatch) {
        sources.push(new HLSSource({
            name: "HLS",
            url: hlsMatch.slice(1, 2).join("")
        }));
    }
    if (highMatch) {
        sources.push(new VideoUrlSource({
            name: "High (MP4)",
            url: highMatch.slice(1, 2).join(""),
            container: "video/mp4"
        }));
    }
    if (lowMatch) {
        sources.push(new VideoUrlSource({
            name: "Low (MP4)",
            url: lowMatch.slice(1, 2).join(""),
            container: "video/mp4"
        }));
    }

    if (sources.length === 0) {
        throw new ScriptException("No playable streams found (page HTML length: " + html.length + ")");
    }

    const thumbMatch = html.match(/setThumbUrl169\(['"](.+?)['"]\)/);
    const thumbnail = thumbMatch ? thumbMatch.slice(1, 2).join("") : "";

    const uploaderMatch = html.match(/<a[^>]+href="\/channels\/([^"]+)"[^>]*>([^<]+)<\/a>/);
    const uploaderId = uploaderMatch ? uploaderMatch.slice(1, 2).join("") : "unknown";
    const uploaderName = uploaderMatch ? decodeEntities(uploaderMatch.slice(2, 3).join("")) : "XVideos";

    const author = new PlatformAuthorLink(
        new PlatformID(PLATFORM, uploaderId, config.id),
        uploaderName,
        uploaderId !== "unknown" ? `${BASE_URL}/channels/${uploaderId}` : BASE_URL
    );

    return new PlatformVideoDetails({
        id: new PlatformID(PLATFORM, url, config.id),
        name: title,
        thumbnails: new Thumbnails([new Thumbnail(thumbnail, 0)]),
        author: author,
        url: url,
        video: new VideoSourceDescriptor(sources)
    });
};

function getVideos(pageUrl, page) {
    const targetUrl = page > 1 ? `${pageUrl}${pageUrl.includes("?") ? "&" : "?"}p=${page - 1}` : pageUrl;
    const resp = http.GET(targetUrl, HEADERS);

    if (!resp.isOk) {
        throw new ScriptException(`HTTP Error ${resp.code} fetching ${targetUrl}`);
    }

    const videos = [];
    const blocks = resp.body.split(/id=["']video_\d+["']/);
    blocks.shift();

    if (blocks.length === 0) {
        throw new ScriptException("0 video blocks parsed (HTML length: " + resp.body.length + ")");
    }

    for (let i = 0; i < blocks.length; i++) {
        const block = blocks.slice(i, i + 1).join("");
        const linkMatch = block.match(/href=["'](\/video[^"']+)["'][^>]*title=["']([^"']+)["']/);
        const imgMatch = block.match(/data-src=["']([^"']+)["']/) || block.match(/<img[^>]+src=["']([^"']+)["']/);
        const durationMatch = block.match(/<span class=["']duration["']>([^<]+)<\/span>/);

        if (linkMatch) {
            const path = linkMatch.slice(1, 2).join("");
            const title = decodeEntities(linkMatch.slice(2, 3).join(""));
            const thumb = imgMatch ? imgMatch.slice(1, 2).join("") : "";
            const durationStr = durationMatch ? durationMatch.slice(1, 2).join("") : "0";
            const videoUrl = `${BASE_URL}${path}`;

            videos.push(new PlatformVideo({
                id: new PlatformID(PLATFORM, videoUrl, config.id),
                name: title,
                thumbnails: new Thumbnails([new Thumbnail(thumb, 0)]),
                author: new PlatformAuthorLink(new PlatformID(PLATFORM, "xvideos", config.id), "XVideos", BASE_URL),
                uploadDate: 0,
                duration: parseDuration(durationStr),
                viewCount: 0,
                url: videoUrl,
                isLive: false
            }));
        }
    }

    const pager = new VideoPager(videos, videos.length > 0, { pageUrl: pageUrl, page: page });
    pager.nextPage = function () {
        return getVideos(pageUrl, page + 1);
    };
    return pager;
}

function parseDuration(str) {
    let seconds = 0;
    const hours = str.match(/(\d+)\s*h/);
    const mins = str.match(/(\d+)\s*min/);
    const secs = str.match(/(\d+)\s*sec/);
    if (hours) seconds += parseInt(hours.slice(1, 2).join(""), 10) * 3600;
    if (mins) seconds += parseInt(mins.slice(1, 2).join(""), 10) * 60;
    if (secs) seconds += parseInt(secs.slice(1, 2).join(""), 10);
    return seconds;
}

function decodeEntities(str) {
    return str
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, "\"")
        .replace(/&#039;/g, "'")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">");
}
