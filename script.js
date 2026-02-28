document.addEventListener('DOMContentLoaded', () => {
    // 【重要】請注意：部署到正式環境 (如 Vercel) 時，
    // 請務必到 Google Cloud 控制台，將此金鑰的「應用程式限制」設定為只能由您的專屬網域呼叫。
    const API_KEY = 'AIzaSyB6294zbJrRW0MYS1f2q1ICOkQXRiJkWhA';

    const urlInput = document.getElementById('channel-url');
    const fetchBtn = document.getElementById('fetch-btn');
    const errorMessage = document.getElementById('error-message');
    const errorText = errorMessage.querySelector('.error-text');
    const resultsWrapper = document.getElementById('results-wrapper');
    const tableContainer = document.getElementById('table-container');
    const controlsContainer = document.getElementById('controls-container');
    const tableBody = document.getElementById('table-body');
    const videoCount = document.getElementById('video-count');
    const copyAllBtn = document.getElementById('copy-all-btn');
    const sortSelect = document.getElementById('sort-select');

    const btnText = fetchBtn.querySelector('.btn-text');
    const btnIcon = fetchBtn.querySelector('.ph-chart-bar');
    const loadingSpinner = fetchBtn.querySelector('.loading-spinner');
    const loadingState = document.getElementById('loading-state');

    let allVideos = [];

    function showError(msg) {
        errorText.textContent = msg;
        errorMessage.classList.remove('hidden');
        setTimeout(() => {
            errorMessage.classList.add('hidden');
        }, 10000);
    }

    function hideError() {
        errorMessage.classList.add('hidden');
    }

    function setLoading(isLoading) {
        urlInput.disabled = isLoading;
        fetchBtn.disabled = isLoading;
        sortSelect.disabled = isLoading;

        if (isLoading) {
            btnText.classList.add('hidden');
            btnIcon.classList.add('hidden');
            loadingSpinner.classList.remove('hidden');
            resultsWrapper.classList.remove('hidden');
            loadingState.classList.remove('hidden');
            tableContainer.classList.add('hidden');
            controlsContainer.classList.add('hidden');
        } else {
            btnText.classList.remove('hidden');
            btnIcon.classList.remove('hidden');
            loadingSpinner.classList.add('hidden');
            loadingState.classList.add('hidden');
        }
    }

    function formatNumber(num) {
        return new Intl.NumberFormat('en-US').format(num);
    }

    function formatDate(dateString) {
        const date = new Date(dateString);
        return date.toLocaleDateString('zh-TW', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        });
    }

    function sortVideosData() {
        const sortVal = sortSelect.value;
        allVideos.sort((a, b) => {
            if (sortVal === 'views') return b.view_count - a.view_count;
            if (sortVal === 'likes') return b.like_count - a.like_count;
            if (sortVal === 'date-desc') return new Date(b.published_at) - new Date(a.published_at);
            if (sortVal === 'date-asc') return new Date(a.published_at) - new Date(b.published_at);
            return 0;
        });
    }

    function renderTable() {
        tableBody.innerHTML = '';
        allVideos.forEach(v => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>
                    <a href="${v.url}" target="_blank" class="video-title" title="${v.title}">${v.title}</a>
                </td>
                <td class="numeric">${formatNumber(v.view_count)}</td>
                <td class="numeric">${formatNumber(v.like_count)}</td>
                <td class="numeric date-text">${formatDate(v.published_at)}</td>
            `;
            tableBody.appendChild(tr);
        });
    }

    // 網址解析函數（等同於之前的 Python 版本）
    function extractChannelInfo(url) {
        const channelRegex = /\/channel\/([a-zA-Z0-9_\-]+)/;
        const channelMatch = url.match(channelRegex);
        if (channelMatch) return { type: 'channelId', value: channelMatch[1] };

        const handleRegex = /(?:youtube\.com|youtu\.be)\/(?:@|c\/|user\/)?([^/?&#\s]+)/;
        const handleMatch = url.match(handleRegex);
        if (handleMatch) {
            let handle = handleMatch[1];
            if (url.includes('@')) handle = '@' + handle;
            return { type: 'handle', value: handle };
        }

        return null;
    }

    // 協助請求 YouTube API 的包裝函數
    async function fetchYouTubeAPI(endpoint, params) {
        const url = new URL(`https://www.googleapis.com/youtube/v3/${endpoint}`);
        url.searchParams.append('key', API_KEY);
        for (const [key, value] of Object.entries(params)) {
            url.searchParams.append(key, value);
        }

        const res = await fetch(url.toString());
        const data = await res.json();

        if (!res.ok) {
            if (res.status === 403) throw new Error('YouTube API 拒絕存取，可能是您的 API 配額(Quota)已耗盡或金鑰受限制。');
            if (res.status === 400) throw new Error('與 YouTube 連接時發送了錯誤的請求，請確認網址格式。');
            throw new Error(data.error?.message || 'YouTube API 發生未知錯誤');
        }
        return data;
    }

    fetchBtn.addEventListener('click', async () => {
        const url = urlInput.value.trim();

        if (!url) {
            showError('請輸入 YouTube 頻道網址');
            return;
        }

        hideError();
        setLoading(true);

        try {
            const info = extractChannelInfo(url);
            if (!info) {
                throw new Error('無法解析這段網址結構，請嘗試使用含有 /channel/ 或 /@ 的網址。');
            }

            let channelId = null;

            // 1. 若只有 handle，透過 Search API 轉換為 Channel ID
            if (info.type === 'handle') {
                const searchData = await fetchYouTubeAPI('search', {
                    part: 'snippet',
                    q: info.value,
                    type: 'channel',
                    maxResults: 1
                });
                if (!searchData.items || searchData.items.length === 0) {
                    throw new Error(`找不到名為 ${info.value} 的頻道，請確認網址是否正確。`);
                }
                channelId = searchData.items[0].snippet.channelId;
            } else {
                channelId = info.value;
            }

            // 2. 獲取該頻道的「上傳影片 (Uploads)」播放清單 ID
            const channelData = await fetchYouTubeAPI('channels', {
                part: 'contentDetails',
                id: channelId
            });
            if (!channelData.items || channelData.items.length === 0) {
                throw new Error('無法從 YouTube 獲取該頻道內容。');
            }
            const uploadsPlaylistId = channelData.items[0].contentDetails.relatedPlaylists.uploads;

            // 3. 抓取播放清單內所有影片的 ID
            let videoIds = [];
            let nextPageToken = '';
            const MAX_VIDEOS_CAP = 5000;

            while (true) {
                const playlistData = await fetchYouTubeAPI('playlistItems', {
                    part: 'contentDetails',
                    playlistId: uploadsPlaylistId,
                    maxResults: 50,
                    pageToken: nextPageToken
                });

                playlistData.items.forEach(item => {
                    videoIds.push(item.contentDetails.videoId);
                });

                nextPageToken = playlistData.nextPageToken;
                if (!nextPageToken || videoIds.length >= MAX_VIDEOS_CAP) break;
            }

            if (videoIds.length === 0) {
                throw new Error('該頻道目前沒有公開上傳的影片。');
            }

            // 4. 批次向 YouTube 查詢影片詳細統計數據
            allVideos = [];
            for (let i = 0; i < videoIds.length; i += 50) {
                const batchIds = videoIds.slice(i, i + 50).join(',');
                const videoData = await fetchYouTubeAPI('videos', {
                    part: 'snippet,statistics',
                    id: batchIds
                });

                videoData.items.forEach(item => {
                    allVideos.push({
                        id: item.id,
                        url: `https://www.youtube.com/watch?v=${item.id}`,
                        title: item.snippet.title,
                        published_at: item.snippet.publishedAt,
                        view_count: parseInt(item.statistics.viewCount || 0),
                        like_count: parseInt(item.statistics.likeCount || 0)
                    });
                });
            }

            videoCount.textContent = formatNumber(allVideos.length);
            sortVideosData();
            renderTable();

            setTimeout(() => {
                tableContainer.classList.remove('hidden');
                controlsContainer.classList.remove('hidden');
            }, 100);

        } catch (error) {
            resultsWrapper.classList.add('hidden');
            showError(error.message);
        } finally {
            setLoading(false);
        }
    });

    urlInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            fetchBtn.click();
        }
    });

    sortSelect.addEventListener('change', () => {
        sortVideosData();
        renderTable();
    });

    copyAllBtn.addEventListener('click', () => {
        if (allVideos.length === 0) return;

        const pureUrls = allVideos.map(v => v.url).join('\n');
        navigator.clipboard.writeText(pureUrls).then(() => {
            const toast = document.getElementById('toast');
            toast.classList.remove('hidden');

            const originalHTML = copyAllBtn.innerHTML;
            copyAllBtn.innerHTML = '<i class="ph-bold ph-check"></i><span>已複製！</span>';
            copyAllBtn.style.background = 'rgba(34, 197, 94, 0.2)';
            copyAllBtn.style.borderColor = 'rgba(34, 197, 94, 0.4)';

            setTimeout(() => {
                toast.classList.add('hidden');
                copyAllBtn.innerHTML = originalHTML;
                copyAllBtn.style.background = '';
                copyAllBtn.style.borderColor = '';
            }, 3000);
        }).catch(err => {
            showError('複製失敗，可能因為剪貼簿無權限。');
        });
    });
});
