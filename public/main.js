let isStreaming = false;

function setStreamingStatus(streaming) {
    let statusElem = document.querySelector('#streaming-status');
    let streamButton = document.querySelector('#toggle-stream');

    // Switch classes for the colours
    for (const elem of [statusElem, streamButton]) {
        elem.classList.replace(`stream-${!streaming}`, `stream-${streaming}`);
    }

    statusElem.textContent = streaming;
    streamButton.textContent = streaming ? 'STOP' : 'START';

    isStreaming = streaming;
}

function setTemperature(temp) {
    let tempElem = document.querySelector('#soc-temp');
    tempElem.textContent = temp;
}

async function requestUrl(url) {
    try {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Response status: ${response.status}`);
        }

        const result = await response.json();
        console.log(result);
        return result;
    } catch (err) {
        console.error(err.message);
        return undefined;
    }
}

async function refreshStatus() {
    const url = '/api/status';
    const data = await requestUrl(url);
    if (data === undefined) return;

    setStreamingStatus(data['streaming']);
    setTemperature(data['soc-temp']);
}

async function toggleStream() {
    const url = '/api/toggle-stream';
    await requestUrl(url);
    if (data === undefined) return;

    refreshStatus();
}

setInterval(refreshStatus, 1000);
