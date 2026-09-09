//! Serves the exported Harbor demo over plain HTTP on a loopback port.
//!
//! The crawler drives an external Chromium, which cannot load `tauri://`
//! URLs, so the demo product has to exist as a real web server. In release
//! builds the whole static export is embedded in the binary; in development
//! `next dev` is already serving it, so we point at that instead.

/// Returns the URL of the demo product, starting the embedded server if needed.
pub fn start(dev_url: Option<String>) -> Result<String, String> {
    #[cfg(debug_assertions)]
    {
        let base = dev_url.ok_or("No devUrl configured for the sandbox")?;
        Ok(format!("{}/sandbox", base.trim_end_matches('/')))
    }
    #[cfg(not(debug_assertions))]
    {
        let _ = dev_url;
        embedded::start()
    }
}

#[cfg(not(debug_assertions))]
mod embedded {
    use include_dir::{include_dir, Dir, File};
    use std::net::TcpListener;
    use tiny_http::{Header, Response, Server, StatusCode};

    // Next writes the export into `distDir` (.next-tauri), not `out`, when
    // output is "export". Must match build.frontendDist in tauri.conf.json.
    static SITE: Dir<'_> = include_dir!("$CARGO_MANIFEST_DIR/../.next-tauri");

    pub fn start() -> Result<String, String> {
        let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
        let port = listener.local_addr().map_err(|e| e.to_string())?.port();
        let server = Server::from_listener(listener, None).map_err(|e| e.to_string())?;
        std::thread::Builder::new()
            .name("probe-sandbox-http".into())
            .spawn(move || serve(server))
            .map_err(|e| e.to_string())?;
        Ok(format!("http://127.0.0.1:{port}/sandbox"))
    }

    fn serve(server: Server) {
        for request in server.incoming_requests() {
            let path = request.url().split('?').next().unwrap_or("/");
            let (file, status) = match resolve(path) {
                Some(file) => (Some(file), 200),
                None => (SITE.get_file("404.html"), 404),
            };
            let response = match file {
                Some(file) => {
                    let mime = mime_guess::from_path(file.path())
                        .first_or_octet_stream()
                        .to_string();
                    let header = Header::from_bytes("Content-Type", mime.as_bytes())
                        .expect("static header is valid");
                    Response::from_data(file.contents().to_vec())
                        .with_status_code(StatusCode(status))
                        .with_header(header)
                }
                None => Response::from_data(b"Not found".to_vec())
                    .with_status_code(StatusCode(404)),
            };
            let _ = request.respond(response);
        }
    }

    /// Mirrors how Next.js static exports are addressed: `/x` may live at
    /// `x`, `x.html`, or `x/index.html`.
    fn resolve(path: &str) -> Option<&'static File<'static>> {
        let trimmed = path.trim_matches('/');
        let candidates: Vec<String> = if trimmed.is_empty() {
            vec!["index.html".into()]
        } else {
            vec![
                trimmed.to_string(),
                format!("{trimmed}.html"),
                format!("{trimmed}/index.html"),
            ]
        };
        candidates
            .iter()
            .find_map(|candidate| SITE.get_file(candidate))
    }
}
