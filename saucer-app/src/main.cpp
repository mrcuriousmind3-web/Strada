#include <saucer/smartview.hpp>

#include <algorithm>
#include <cctype>
#include <cstdint>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <map>
#include <string>
#include <string_view>
#include <vector>

#ifdef _WIN32
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#endif

namespace fs = std::filesystem;

namespace
{
    fs::path get_exe_dir()
    {
#ifdef _WIN32
        std::wstring buf(32768, L'\0');
        DWORD len = GetModuleFileNameW(nullptr, buf.data(), static_cast<DWORD>(buf.size()));
        buf.resize(len);
        return fs::path(buf).parent_path();
#else
        std::error_code ec;
        auto self = fs::read_symlink("/proc/self/exe", ec);
        return ec ? fs::current_path() : self.parent_path();
#endif
    }

    fs::path get_profile_path()
    {
#ifdef _WIN32
        const char *base = std::getenv("LOCALAPPDATA");
        fs::path dir = base ? fs::path(base) / "VELOCE-Saucer" : get_exe_dir();
#else
        const char *home = std::getenv("HOME");
        fs::path dir = home ? fs::path(home) / ".local" / "share" / "VELOCE-Saucer" : get_exe_dir();
#endif
        std::error_code ec;
        fs::create_directories(dir, ec);
        return dir / "profile.json";
    }

    std::string to_lower(std::string s)
    {
        std::transform(s.begin(), s.end(), s.begin(), [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
        return s;
    }

    std::string mime_for(const fs::path &p)
    {
        const auto ext = to_lower(p.extension().string());
        if (ext == ".html" || ext == ".htm") return "text/html; charset=utf-8";
        if (ext == ".js" || ext == ".mjs")   return "text/javascript; charset=utf-8";
        if (ext == ".css")                   return "text/css; charset=utf-8";
        if (ext == ".json")                  return "application/json; charset=utf-8";
        if (ext == ".svg")                   return "image/svg+xml";
        if (ext == ".png")                   return "image/png";
        if (ext == ".jpg" || ext == ".jpeg") return "image/jpeg";
        if (ext == ".webp")                  return "image/webp";
        if (ext == ".ico")                   return "image/x-icon";
        if (ext == ".wasm")                  return "application/wasm";
        if (ext == ".glb")                   return "model/gltf-binary";
        if (ext == ".mp3")                   return "audio/mpeg";
        if (ext == ".ogg")                   return "audio/ogg";
        if (ext == ".wav")                   return "audio/wav";
        if (ext == ".woff2")                 return "font/woff2";
        return "application/octet-stream";
    }

    std::string read_text_file(const fs::path &p)
    {
        std::ifstream f(p, std::ios::binary);
        if (!f) return "{}";
        return std::string(std::istreambuf_iterator<char>(f), std::istreambuf_iterator<char>());
    }

    bool write_text_file(const fs::path &p, const std::string &text)
    {
        std::ofstream f(p, std::ios::binary | std::ios::trunc);
        if (!f) return false;
        f.write(text.data(), static_cast<std::streamsize>(text.size()));
        return static_cast<bool>(f);
    }

    bool is_within_dir(const fs::path &root, const fs::path &target)
    {
        std::error_code ec;
        auto canon_root   = fs::weakly_canonical(root, ec);
        auto canon_target = fs::weakly_canonical(target, ec);
        if (ec) return false;
        auto r_it = canon_root.begin();
        auto t_it = canon_target.begin();
        for (; r_it != canon_root.end(); ++r_it, ++t_it)
        {
            if (t_it == canon_target.end() || *r_it != *t_it) return false;
        }
        return true;
    }
} // namespace

coco::stray start(saucer::application *app)
{
    auto win_res = saucer::window::create(app);
    if (!win_res.has_value())
    {
        co_return;
    }
    auto window = *win_res;

    window->set_title("VELOCE v5.0.0 (Saucer)");
    window->set_size({.w = 1280, .h = 760});
    window->set_min_size({.w = 960, .h = 540});
    window->set_background({.r = 11, .g = 15, .b = 24, .a = 255});

    auto wv_res = saucer::smartview::create({
        .window                = window,
        .attributes            = true,
        .persistent_cookies    = true,
        .hardware_acceleration = true,
        .browser_flags         = {
            "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection",
            "--ignore-gpu-blocklist",
            "--enable-webgl",
            "--enable-gpu-rasterization",
            "--disable-renderer-backgrounding",
        },
    });
    if (!wv_res.has_value())
    {
        co_return;
    }
    auto webview = std::move(*wv_res);

    const fs::path app_dir = get_exe_dir() / "app";

    webview.handle_scheme("veloce", [app_dir](saucer::scheme::request req, saucer::scheme::executor exec)
    {
        const auto &[resolve, reject] = exec;

        fs::path rel = req.url().path().relative_path();
        if (rel.empty() || rel == ".")
        {
            rel = "index.html";
        }

        const fs::path full = app_dir / rel;
        if (!is_within_dir(app_dir, full) || !fs::is_regular_file(full))
        {
            return reject(saucer::scheme::error::not_found);
        }

        std::ifstream file(full, std::ios::binary | std::ios::ate);
        if (!file)
        {
            return reject(saucer::scheme::error::failed);
        }

        const auto end_pos = file.tellg();
        if (end_pos < 0)
        {
            return reject(saucer::scheme::error::failed);
        }

        std::vector<std::uint8_t> bytes(static_cast<std::size_t>(end_pos));
        file.seekg(0, std::ios::beg);
        if (!bytes.empty())
        {
            file.read(reinterpret_cast<char *>(bytes.data()), static_cast<std::streamsize>(bytes.size()));
        }

        return resolve(saucer::scheme::response{
            .data    = saucer::stash::from(std::move(bytes)),
            .mime    = mime_for(full),
            .headers = {
                {"Access-Control-Allow-Origin", "*"},
                {"Cache-Control", "no-store"},
            },
            .status  = 200,
        });
    });

    const fs::path profile_file = get_profile_path();

    webview.expose("get_version", []() -> std::string { return "5.0.0"; });
    webview.expose("get_profile_str", [profile_file]() -> std::string { return read_text_file(profile_file); });
    webview.expose("save_profile_str", [profile_file](std::string json_str) -> bool { return write_text_file(profile_file, json_str); });
    webview.expose("toggle_fullscreen", [window]() -> bool
    {
        const bool next = !window->fullscreen();
        window->set_fullscreen(next);
        return next;
    });
    webview.expose("set_title", [window](std::string text)
    {
        if (text.size() > 120) text.resize(120);
        window->set_title(text);
    });
    webview.expose("quit_app", [app]() { app->quit(); });

    webview.set_url("veloce://app/index.html");
    window->show();

    co_await app->finish();
}

int main()
{
    saucer::webview::register_scheme("veloce");
    return saucer::application::create({.id = "com.veloce.saucer"})->run(start);
}
