const PLATFORM = "XVideos";
const BASE_URL = "https://xvideos.com";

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

source.getVideoDetails = function (url) {
    const resp = http.GET(url, {});
    if (!resp.isOk) {
        throw new ScriptException(`Failed to load video page: ${resp.code}`);
    }

    const html = resp.body;
    const titleMatch = html.match(/setVideoTitle\(['"](.+?)['"]\)/);
    const title = titleMatch ? titleMatch.at(1) : "Untitled Video";

    const hlsMatch = html.match(/setVideoHLS\(['"](.+?)['"]\)/);
    const highMatch = html.match(/setVideoUrlHigh\(['"](.+?)['"]\)/);
    const lowMatch = html.match(/setVideoUrlLow\(['"](.+?)['"]\)/);

    const sources = [];
    if (hlsMatch) {
        sources.push(new HLSSource({
            name: "HLS",
            url: hlsMatch.at(1)
        }));
    }
    if (highMatch) {
        sources.push(new VideoUrlSource({
            name: "High",
            url: highMatch.at(1),
            container: "video/mp4"
        }));
    }
    if (lowMatch) {
        sources.push(new VideoUrlSource({
            name: "Low",
            url: lowMatch.at(1),
            container: "video/mp4"
        }));
    }

    const thumbMatch = html.match(/setThumbUrl169\(['"](.+?)['"]\)/);
    const thumbnail = thumbMatch ? thumbMatch.at(1) : "";

    const uploaderMatch = html.match(/<a[^>]+href="\/channels\/([^"]+)"[^>]*>([^<]+)<\/a>/);
    const author = uploaderMatch ? new PlatformAuthorLink(
        new PlatformID(PLATFORM, uploaderMatch.at(1), config.id),
        uploaderMatch.at(2),
        `${BASE_URL}/channels/${uploaderMatch.at(1)}`
    ) : new PlatformAuthorLink(new PlatformID(PLATFORM, "unknown", config.id), "Unknown", BASE_URL);

    return new PlatformVideoDetails({
        id: new PlatformID(PLATFORM, url, config.id),
        name: title,
        thumbnails: new Thumbnails([new Thumbnail(thumbnail, 0)]),
        author: author,
        url: url,
        video: new VideoSourceDescriptor(sources)
    });
};

source.isContentDetailsUrl = function (url) {
    return /xvideos\.com\/video/i.test(url);
};

function getVideos(pageUrl, page) {
    const targetUrl = page > 1 ? `${pageUrl}${pageUrl.includes("?") ? "&" : "?"}p=${page - 1}` : pageUrl;
    const resp = http.GET(targetUrl, {});

    if (!resp.isOk) {
        throw new ScriptException(`HTTP Error ${resp.code} fetching ${targetUrl}`);
    }

    const videos = [];
    const blockRegex = /<div id="video_\d+"[^>]*class="[^"]*thumb-block[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/g;
    let match;

    while ((match = blockRegex.exec(resp.body)) !== null) {
        const block = match.at(1);
        const linkMatch = block.match(/<a href="(\/video[^"]+)"[^>]*title="([^"]+)"/);
        const imgMatch = block.match(/data-src="([^"]+)"/) || block.match(/<img[^>]+src="([^"]+)"/);
        const durationMatch = block.match(/<span class="duration">([^<]+)<\/span>/);

        if (linkMatch) {
            const videoUrl = `${BASE_URL}${linkMatch.at(1)}`;
            const title = linkMatch.at(2);
            const thumb = imgMatch ? imgMatch.at(1) : "";
            const duration = parseDuration(durationMatch ? durationMatch.at(1) : "0");

            videos.push(new PlatformVideo({
                id: new PlatformID(PLATFORM, videoUrl, config.id),
                name: title,
                thumbnails: new Thumbnails([new Thumbnail(thumb, 0)]),
                author: new PlatformAuthorLink(new PlatformID(PLATFORM, "xvideos", config.id), "XVideos", BASE_URL),
                uploadDate: 0,
                duration: duration,
                viewCount: 0,
                url: videoUrl,
                isLive: false
            }));
        }
    }

    const pager = new VideoPager(videos, videos.length > 0, { pageUrl, page });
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
    if (hours) seconds += parseInt(hours.at(1), 10) * 3600;
    if (mins) seconds += parseInt(mins.at(1), 10) * 60;
    if (secs) seconds += parseInt(secs.at(1), 10);
    return seconds;
}
