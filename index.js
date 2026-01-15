const express = require("express");
const axios = require("axios");
const cheerio = require("cheerio");
const cors = require("cors");

// ============ CONFIG ============
const CONFIG = {
  PORT: process.env.PORT || 8080,
  BASE_URL: "http://45.11.57.217",
  AUTHOR: "Fadila Fitra Kusuma Jaya",
};

// List proxy gratis (bisa ditambah/diganti)
const PROXIES = [
  null, // tanpa proxy (coba dulu)
  "https://api.allorigins.win/raw?url=",
  "https://corsproxy.io/?",
  "https://api.codetabs.com/v1/proxy?quest=",
];

// ============ HELPERS ============
const fetchHTML = async (url, proxyIndex = 0) => {
  const proxy = PROXIES[proxyIndex];
  const targetUrl = proxy ? `${proxy}${encodeURIComponent(url)}` : url;
  
  try {
    const { data } = await axios.get(targetUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9,id;q=0.8",
      },
      timeout: 30000,
    });
    return cheerio.load(data);
  } catch (err) {
    if (proxyIndex < PROXIES.length - 1) {
      console.log(`Proxy ${proxyIndex} gagal, mencoba proxy ${proxyIndex + 1}...`);
      return fetchHTML(url, proxyIndex + 1);
    }
    throw err;
  }
};

const sendError = (res, message = "Terjadi kesalahan atau halaman tidak ditemukan", error = null) => {
  console.error("Error:", message, error?.message || "");
  res.status(500).json({ message, author: CONFIG.AUTHOR });
};

const cleanLink = (href) => {
  return (href || "").replace(CONFIG.BASE_URL + "/", "").replace(/\/$/, "");
};

const getImage = ($el, selector) => {
  const img = $el.find(selector);
  return img.attr("src") || img.attr("data-src") || img.attr("data-lazy-src") || "";
};

// ============ PARSERS ============
// Parser untuk Drama Update (Homepage - dengan episode & timeago)
const parseDramaUpdate = ($) => {
  const list = [];
  $(".bixbox .listupd .bs").each((_, el) => {
    const item = $(el);
    const bsx = item.find(".bsx");
    const link = bsx.find("> a");
    
    list.push({
      judul: item.find(".tt h2").text().trim() || item.find(".tt").first().contents().first().text().trim(),
      img: getImage(item, ".limit img"),
      type: item.find(".limit .typez").text().trim() || "Drama",
      status: item.find(".limit .status").text().trim() || "Ongoing",
      episode: item.find(".limit .bt .epx").text().trim(),
      subtitle: item.find(".limit .bt .sb").text().trim(),
      update: item.find(".ttt .timeago").text().trim(),
      link: cleanLink(link.attr("href")),
    });
  });
  return list;
};

// Parser untuk Series List (/series/ - daftar semua drama)
const parseSeriesList = ($) => {
  const list = [];
  $(".listupd .bs").each((_, el) => {
    const item = $(el);
    const bsx = item.find(".bsx");
    const link = bsx.find("> a");
    
    list.push({
      judul: item.find(".tt h2").text().trim() || item.find(".tt").first().contents().first().text().trim(),
      img: getImage(item, ".limit img"),
      type: item.find(".limit .typez").text().trim() || "Drama",
      status: item.find(".limit .bt .epx").text().trim() || "Ongoing",
      subtitle: item.find(".limit .bt .sb").text().trim(),
      link: cleanLink(link.attr("href")),
    });
  });
  return list;
};

// Parser untuk Detail Drama
const parseDetail = ($) => {
  // Helper untuk ambil data dari .spe
  const getInfo = (label) => {
    const span = $(`.info-content .spe span:contains('${label}')`);
    return span.text().replace(`${label}:`, "").trim();
  };

  // Genres
  const genres = [];
  $(".genxed a").each((_, el) => genres.push($(el).text().trim()));

  // Cast/Artis
  const cast = [];
  $(".spe span:contains('Artis') a").each((_, el) => cast.push($(el).text().trim()));

  // Director
  const directors = [];
  $(".spe span:contains('Sutradara') a").each((_, el) => directors.push($(el).text().trim()));

  // Network
  const networks = [];
  $(".spe span:contains('Network') a").each((_, el) => networks.push($(el).text().trim()));

  // Tags
  const tags = [];
  $(".bottom.tags a").each((_, el) => tags.push($(el).text().trim()));

  // Episodes
  const episodes = [];
  $(".eplister ul li").each((_, el) => {
    const item = $(el);
    const link = item.find("a");
    episodes.push({
      episode: item.find(".epl-num").text().trim(),
      title: item.find(".epl-title").text().trim(),
      date: item.find(".epl-date").text().trim(),
      link: cleanLink(link.attr("href")),
    });
  });

  // Recommendations
  const recommendations = [];
  $(".bixbox:has(.releases h3:contains('Rekomendasi')) .listupd .bs").each((_, el) => {
    const item = $(el);
    const link = item.find(".bsx > a");
    recommendations.push({
      judul: item.find(".tt h2").text().trim(),
      img: getImage(item, ".limit img"),
      type: item.find(".limit .typez").text().trim(),
      link: cleanLink(link.attr("href")),
    });
  });

  return {
    title: $(".entry-title").text().trim(),
    alternative: $(".alter").text().trim(),
    img: getImage($(".thumb"), "img"),
    rating: $(".rating strong").text().replace("Rating ", "").trim(),
    status: getInfo("Status"),
    network: networks,
    released: getInfo("Dirilis"),
    duration: getInfo("Durasi"),
    country: getInfo("Negara"),
    type: getInfo("Tipe"),
    total_episode: getInfo("Episode"),
    directors,
    cast,
    genres,
    tags,
    sinopsis: $(".entry-content[itemprop='description'] p").text().trim(),
    trailer: $(".bixbox.trailer iframe").attr("src") || "",
    episode_list: episodes,
    recommendations,
  };
};

// Parser untuk Episode/Watch Page
const parseEpisode = ($) => {
  // Streaming servers
  const streaming = [];
  $("select.mirror option").each((_, el) => {
    const option = $(el);
    const value = option.attr("value");
    const name = option.text().trim();
    if (value && name !== "Pilih Server Video") {
      // Decode base64 untuk mendapatkan iframe src
      let embedUrl = "";
      let embedHtml = "";
      try {
        embedHtml = Buffer.from(value, "base64").toString("utf-8");
        const srcMatch = embedHtml.match(/src="([^"]+)"/i);
        if (srcMatch) embedUrl = srcMatch[1];
      } catch (e) {}
      streaming.push({ 
        name, 
        embed: embedUrl,
        embed_raw: value,
        embed_html: embedHtml
      });
    }
  });

  // Download links
  const downloads = [];
  $(".dlbox ul li:not(.head)").each((_, el) => {
    const item = $(el);
    downloads.push({
      server: item.find(".q b").text().trim(),
      quality: item.find(".w").text().trim(),
      url: item.find(".e a").attr("href") || "",
    });
  });

  // Navigation (prev/next episode)
  const prevEp = $(".naveps .nvs:first-child a").attr("href");
  const nextEp = $(".naveps .nvs:last-child a").attr("href");

  // Series info
  const seriesLink = $(".naveps .nvsc a").attr("href");

  // Other episodes
  const otherEpisodes = [];
  $(".bixbox:has(.releases h3:contains('Episode Lainnya')) .stylefiv").each((_, el) => {
    const item = $(el);
    const link = item.find(".thumb a");
    otherEpisodes.push({
      title: item.find(".inf h2 a").text().trim(),
      img: getImage(item, ".thumb img"),
      link: cleanLink(link.attr("href")),
    });
  });

  // Recommendations
  const recommendations = [];
  $(".bixbox:has(.releases h3:contains('Rekomendasi')) .listupd .bs").each((_, el) => {
    const item = $(el);
    const link = item.find(".bsx > a");
    recommendations.push({
      judul: item.find(".tt h2").text().trim(),
      img: getImage(item, ".limit img"),
      type: item.find(".limit .typez").text().trim(),
      link: cleanLink(link.attr("href")),
    });
  });

  return {
    title: $(".entry-title").text().trim(),
    series_title: $(".single-info h2[itemprop='partOfSeries']").text().trim(),
    alternative: $(".single-info .alter").text().trim(),
    img: getImage($(".single-info .thumb"), "img"),
    type: $(".epx").first().contents().first().text().trim(),
    released: $(".updated").text().trim(),
    rating: $(".single-info .rating strong").text().replace("Rating ", "").trim(),
    sinopsis: $(".single-info .desc").text().trim(),
    streaming,
    downloads,
    prev_episode: prevEp ? cleanLink(prevEp) : null,
    next_episode: nextEp ? cleanLink(nextEp) : null,
    series_link: seriesLink ? cleanLink(seriesLink) : null,
    other_episodes: otherEpisodes,
    recommendations,
  };
};

// ============ APP SETUP ============
const app = express();
app.use(cors());

// ============ ROUTES ============
app.get("/", (_, res) => {
  res.json({ message: "Hallo 👋", author: CONFIG.AUTHOR });
});

// Drama Update (Latest Update)
app.get("/drama/v2/drama-update", async (_, res) => {
  try {
    const $ = await fetchHTML(CONFIG.BASE_URL);
    res.json({
      author: CONFIG.AUTHOR,
      url: CONFIG.BASE_URL,
      drama_list: parseDramaUpdate($),
    });
  } catch (err) {
    sendError(res, "Gagal mengambil data drama update", err);
  }
});

// Drama Update with Pagination
app.get("/drama/v2/page/:page", async (req, res) => {
  const pageNum = parseInt(req.params.page);
  const url = `${CONFIG.BASE_URL}/page/${pageNum}/`;

  try {
    const $ = await fetchHTML(url);
    res.json({
      author: CONFIG.AUTHOR,
      url,
      currentPage: pageNum,
      nextPage: pageNum + 1,
      drama_list: parseDramaUpdate($),
    });
  } catch (err) {
    sendError(res, "Gagal mengambil data drama", err);
  }
});

// Search Drama
app.get("/drama/v2/search/:keyword", async (req, res) => {
  const { keyword } = req.params;
  const url = `${CONFIG.BASE_URL}/?s=${encodeURIComponent(keyword)}`;

  try {
    const $ = await fetchHTML(url);
    res.json({
      author: CONFIG.AUTHOR,
      keyword,
      url,
      drama_list: parseDramaUpdate($),
    });
  } catch (err) {
    sendError(res, "Gagal mencari drama", err);
  }
});

// Search Drama with Pagination
app.get("/drama/v2/search/:keyword/page/:page", async (req, res) => {
  const { keyword, page } = req.params;
  const pageNum = parseInt(page);
  const url = `${CONFIG.BASE_URL}/page/${pageNum}/?s=${encodeURIComponent(keyword)}`;

  try {
    const $ = await fetchHTML(url);
    res.json({
      author: CONFIG.AUTHOR,
      keyword,
      url,
      currentPage: pageNum,
      nextPage: pageNum + 1,
      drama_list: parseDramaUpdate($),
    });
  } catch (err) {
    sendError(res, "Gagal mencari drama", err);
  }
});

// List by Type (Drama, Movie, TV Show)
app.get("/drama/v2/type/:type", async (req, res) => {
  const { type } = req.params;
  const url = `${CONFIG.BASE_URL}/series/?status=&type=${encodeURIComponent(type)}&order=update`;

  try {
    const $ = await fetchHTML(url);
    res.json({
      author: CONFIG.AUTHOR,
      type,
      url,
      drama_list: parseSeriesList($),
    });
  } catch (err) {
    sendError(res, "Gagal mengambil data by type", err);
  }
});

// All Series (Semua Drama Korea Terbaru)
app.get("/drama/v2/series", async (_, res) => {
  const url = `${CONFIG.BASE_URL}/series/?country%5B%5D=south-korea&status=&type=Drama&order=update`;

  try {
    const $ = await fetchHTML(url);
    res.json({
      author: CONFIG.AUTHOR,
      url,
      drama_list: parseSeriesList($),
    });
  } catch (err) {
    sendError(res, "Gagal mengambil data series", err);
  }
});

// All Series with Pagination
app.get("/drama/v2/series/page/:page", async (req, res) => {
  const pageNum = parseInt(req.params.page);
  const url = `${CONFIG.BASE_URL}/series/?page=${pageNum}&country%5B%5D=south-korea&status=&type=Drama&order=update`;

  try {
    const $ = await fetchHTML(url);
    res.json({
      author: CONFIG.AUTHOR,
      url,
      currentPage: pageNum,
      nextPage: pageNum + 1,
      drama_list: parseSeriesList($),
    });
  } catch (err) {
    sendError(res, "Gagal mengambil data series", err);
  }
});

// Filter Series (dengan query params: status, type, order)
app.get("/drama/v2/series/filter", async (req, res) => {
  const { status = "", type = "", order = "update", page = 1 } = req.query;
  const url = `${CONFIG.BASE_URL}/series/?page=${page}&status=${status}&type=${encodeURIComponent(type)}&order=${order}`;

  try {
    const $ = await fetchHTML(url);
    res.json({
      author: CONFIG.AUTHOR,
      url,
      filter: { status, type, order },
      currentPage: parseInt(page),
      nextPage: parseInt(page) + 1,
      drama_list: parseSeriesList($),
    });
  } catch (err) {
    sendError(res, "Gagal mengambil data series", err);
  }
});

// Detail Drama
app.get("/drama/v2/detail/:slug", async (req, res) => {
  const { slug } = req.params;
  const url = `${CONFIG.BASE_URL}/${slug}/`;

  try {
    const $ = await fetchHTML(url);
    res.json({
      author: CONFIG.AUTHOR,
      url,
      ...parseDetail($),
    });
  } catch (err) {
    sendError(res, "Gagal mengambil detail drama", err);
  }
});

// Watch Episode
app.get("/drama/v2/watch/:slug", async (req, res) => {
  const { slug } = req.params;
  const url = `${CONFIG.BASE_URL}/${slug}/`;

  try {
    const $ = await fetchHTML(url);
    res.json({
      author: CONFIG.AUTHOR,
      url,
      ...parseEpisode($),
    });
  } catch (err) {
    sendError(res, "Gagal mengambil data episode", err);
  }
});

// ============ START SERVER ============
app.listen(CONFIG.PORT, () => {
  console.log(`🚀 Server running on port ${CONFIG.PORT}`);
  console.log(`📖 Base URL: ${CONFIG.BASE_URL}`);
});
