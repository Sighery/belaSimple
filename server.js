const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');
const process = require('process');
const util = require('util');

let isStreaming = false;
const belacoderExec = "/usr/bin/belacoder";
const belacoderPipelinesDir = "/usr/share/belacoder/pipelines";

/* Read the list of pipeline files */
function readDirAbsPath(dir, excludePattern) {
    const pipelines = {};

    try {
        const files = fs.readdirSync(dir);
        const basename = path.basename(dir);

        for (const f in files) {
            const name = basename + '/' + files[f];
            if (excludePattern && name.match(excludePattern)) continue;

            const id = crypto.createHash('sha1').update(name).digest('hex');
            const path = dir + files[f];
            pipelines[id] = { name: name, path: path };
        }
    } catch (err) {
        console.log(`Failed to read the pipeline files in ${dir}:`);
        console.log(err);
    };

    return pipelines;
}

function getPipelines() {
    const setup = {'hw': 'rk3588'};
    const ps = {};
    Object.assign(ps, readDirAbsPath(belacoderPipelinesDir + '/custom/'));

    // Get the hardware-specific pipelines
    let excludePipelines;
    if (setup.hw == 'rk3588' && !fs.existsSync('/dev/hdmirx')) {
        excludePipelines = 'h265_hdmi';
    }
    Object.assign(ps, readDirAbsPath(belacoderPipelinesDir + `/${setup.hw}/`, excludePipelines));

    Object.assign(ps, readDirAbsPath(belacoderPipelinesDir + '/generic/'));

    for (const p in ps) {
        const props = pipelineGetAudioProps(ps[p].path)
        Object.assign(ps[p], props);
    }

    return ps;
}
const pipelines = getPipelines();

function searchPipelines(id) {
    if (pipelines[id]) return pipelines[id];
    return null;
}

// pipeline list in the format needed by the frontend
// function getPipelineList() {
//     const list = {};
//     for (const id in pipelines) {
//         list[id] = { name: pipelines[id].name, asrc: pipelines[id].asrc, acodec: pipelines[id].acodec };
//     }
//     return list;
// }
function getPipelineList() {
    return ['h265_hdmi', 'h265_hdmi_1080p', 'h265_hdmi_1080p25', 'h265_hdmi_1080p29.97', 'h265_hdmi_1080p30', 'h265_hdmi_1440p', 'h265_hdmi_1440p25', 'h265_hdmi_1440p29.97', 'h265_hdmi_1440p30', 'h265_hdmi_4k_2160p', 'h265_hdmi_4k_2160p25', 'h265_hdmi_4k_2160p29.97', 'h265_hdmi_4k_2160p30', 'h265_hdmi_720p', 'h265_hdmi_720p25', 'h265_hdmi_720p29.97', 'h265_hdmi_720p30', 'h265_libuvch264', 'h265_libuvch264_1080p', 'h265_libuvch264_1080p25', 'h265_libuvch264_1080p30', 'h265_libuvch264_1080p60', 'h265_libuvch264_1440p60', 'h265_libuvch264_4k_2160p30', 'h265_libuvch264_720p', 'h265_libuvch264_720p25', 'h265_libuvch264_720p30', 'h265_rtmp_localhost_publish_live_25fps', 'h265_rtmp_localhost_publish_live_30fps', 'h265_rtmp_localhost_publish_live_50fps', 'h265_rtmp_localhost_publish_live_60fps', 'h265_srt_port_4000_25fps', 'h265_srt_port_4000_30fps', 'h265_srt_port_4000_50fps', 'h265_srt_port_4000_60fps', 'h265_test_pattern', 'h265_usb_mjpeg', 'h265_usb_mjpeg_1080p', 'h265_usb_mjpeg_1080p25', 'h265_usb_mjpeg_1080p30', 'h265_usb_mjpeg_720p', 'h265_usb_mjpeg_720p25', 'h265_usb_mjpeg_720p30'];
}

async function readTextFile(file) {
    const readFile = util.promisify(fs.readFile);
    const contents = await readFile(file).catch(function (err) { return undefined });
    if (contents === undefined) return;
    return contents.toString('utf8');
}

async function writeTextFile(file, contents) {
    const writeFile = util.promisify(fs.writeFile);
    await writeFile(file, contents).catch(function () { return false });
    return true;
}

async function removeBitrateOverlay(pipelineFile) {
    let pipeline = await readTextFile(pipelineFile);
    if (!pipeline) return;

    pipeline = pipeline.replace(/textoverlay[^!]*name=overlay[^!]*!/g, '');
    const pipelineTmp = "/tmp/belacoder_pipeline";
    if (!(await writeTextFile(pipelineTmp, pipeline))) return;

    return pipelineTmp;
}

// Hardware monitoring
let sensors = {};

function updateSensorThermal(id, name) {
    try {
        let socTemp = fs.readFileSync(`/sys/class/thermal/thermal_zone${id}/temp`, 'utf8');
        socTemp = parseInt(socTemp) / 1000.0;
        socTemp = `${socTemp.toFixed(1)} °C`;
        sensors[name] = socTemp;
    } catch (err) { };
}

function updateSensorsRk3588() {
    updateSensorThermal(0, 'SoC temperature');
}

setInterval(updateSensorsRk3588, 1000);

/* Main functions */
function currentStatus() {
    return {
        'streaming': isStreaming,
        'soc-temp': sensors['SoC temperature'] || '',
    };
}

function toggleStream() {}

/* Templating */
function renderTemplate(html, data) {
    for (const key in data) {
        const pattern = new RegExp(`{{${key}}}`, 'g');
        html = html.replace(pattern, data[key]);
    }
    return html;
}

function renderMainPage(html) {
    updateSensorsRk3588();
    const data = currentStatus();
    data['pipeline-options'] = getPipelineList().map(p => `<option value="${p}">${p}</option>`).join('\n');
    data['streaming-button'] = isStreaming ? 'STOP' : 'START';
    return renderTemplate(html, data);
}

/* API operations */
function apiStatus(searchParams) {
    return currentStatus();
}

function apiToggleStream(searchParams) {

}

const apiRoutes = {
    'status': apiStatus,
    'toggle-stream': apiToggleStream,
};

const PUBLIC_DIR = path.join(__dirname, 'public');
const mimeTypes = {
    '.html': 'text/html',
    '.css': 'text/css',
    '.js': 'application/javascript',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.ico': 'image/x-icon',
    '.json': 'application/json',
};

const server = http.createServer(function(req, res) {
    // API operations
    if (req.url.startsWith('/api/')) {
        let url = new URL(`http://${process.env.HOST ?? 'localhost'}${req.url}`);
        let route = apiRoutes[url.pathname.replace('/api/', '')] || undefined;

        if (route === undefined) {
            res.writeHead(404);
            return res.end('Not Found');
        }

        res.writeHead(200, { 'Content-Type': mimeTypes['.json'] });
        return res.end(JSON.stringify(route(url.searchParams)));
    }

    // Static files
    let filePath = req.url === '/' ? '/index.html' : req.url;
    filePath = path.join(PUBLIC_DIR, filePath);

    // Prevent directory traversal
    if (!filePath.startsWith(PUBLIC_DIR)) {
        res.writeHead(403);
        return res.end('Forbidden');
    }

    fs.readFile(filePath, 'utf-8', (err, content) => {
        if (err) {
            res.writeHead(err.code === 'ENOENT' ? 404 : 500);
            return res.end(err.code === 'ENOENT' ? 'Not Found' : 'Server Error');
        }

        const ext = path.extname(filePath);
        const mimeType = mimeTypes[ext] || 'application/octet-stream';

        res.writeHead(200, { 'Content-Type': mimeType });

        if (filePath.endsWith('/index.html')) content = renderMainPage(content);

        return res.end(content);
    });
});


function startHttpServer() {
    if (httpListenPorts.length == 0) {
        console.log('HTTP server: no more ports left to try. Exiting...');
        process.exit(1);
    }

    const port = httpListenPorts.shift();
    const desc = (typeof port == 'number') ? `port ${port}` : 'the systemd socket'
    console.log(`HTTP server: trying to start on ${desc}...`);
    server.listen(port);
}

function getSystemdSocket() {
    if (!process.env.LISTEN_FDS) return;
    if (process.env.LISTEN_FDS !== "1") return;

    const firstSystemdSocketFd = 3;
    return { fd: firstSystemdSocketFd };
}

const httpListenPorts = [8081];
if (process.env.PORT) {
    httpListenPorts.unshift(process.env.PORT);
}
const systemdSock = getSystemdSocket();
if (systemdSock) {
    httpListenPorts.unshift(systemdSock);
}
startHttpServer();
