class VideoConcatApp {
    constructor() {
        this.video1File = null;
        this.video2File = null;
        this.video1Info = null;
        this.video2Info = null;
        this.decodedVideoFrames1 = [];
        this.decodedVideoFrames2 = [];
        this.decodedAudioData1 = [];
        this.decodedAudioData2 = [];
        this.encodedVideoChunks = [];
        this.encodedAudioChunks = [];
        this.muxedBuffer = null;
        this.playbackSpeed = 1;
        
        this.initElements();
        this.bindEvents();
        this.checkWebCodecsSupport();
    }

    initElements() {
        this.uploadBox1 = document.getElementById('uploadBox1');
        this.uploadBox2 = document.getElementById('uploadBox2');
        this.fileInput1 = document.getElementById('fileInput1');
        this.fileInput2 = document.getElementById('fileInput2');
        this.fileName1 = document.getElementById('fileName1');
        this.fileName2 = document.getElementById('fileName2');
        this.fileInfo1 = document.getElementById('fileInfo1');
        this.fileInfo2 = document.getElementById('fileInfo2');
        this.startBtn = document.getElementById('startBtn');
        this.downloadBtn = document.getElementById('downloadBtn');
        this.statusContent = document.getElementById('statusContent');
        this.progressBar = document.getElementById('progressBar');
        this.progressFill = document.getElementById('progressFill');
        this.videoPreview = document.getElementById('videoPreview');
        this.preview1 = document.getElementById('preview1');
        this.preview2 = document.getElementById('preview2');
        this.speedOptions = document.getElementById('speedOptions');
    }

    bindEvents() {
        this.uploadBox1.addEventListener('click', () => this.fileInput1.click());
        this.uploadBox2.addEventListener('click', () => this.fileInput2.click());
        
        this.fileInput1.addEventListener('change', (e) => this.handleFileSelect(e, 1));
        this.fileInput2.addEventListener('change', (e) => this.handleFileSelect(e, 2));
        
        this.setupDragDrop(this.uploadBox1, 1);
        this.setupDragDrop(this.uploadBox2, 2);
        
        this.startBtn.addEventListener('click', () => this.startProcessing());
        this.downloadBtn.addEventListener('click', () => this.downloadResult());
        
        this.setupSpeedSelector();
    }

    setupSpeedSelector() {
        const speedBtns = this.speedOptions.querySelectorAll('.speed-btn');
        speedBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                speedBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.playbackSpeed = parseFloat(btn.dataset.speed);
            });
        });
    }

    setupDragDrop(element, videoNum) {
        element.addEventListener('dragover', (e) => {
            e.preventDefault();
            element.classList.add('dragover');
        });
        
        element.addEventListener('dragleave', () => {
            element.classList.remove('dragover');
        });
        
        element.addEventListener('drop', (e) => {
            e.preventDefault();
            element.classList.remove('dragover');
            const file = e.dataTransfer.files[0];
            if (file && file.type === 'video/mp4') {
                this.handleFile(file, videoNum);
            } else {
                this.showError('请上传 MP4 格式的视频文件');
            }
        });
    }

    checkWebCodecsSupport() {
        const missingAPIs = [];
        if (!('VideoDecoder' in window)) missingAPIs.push('VideoDecoder');
        if (!('VideoEncoder' in window)) missingAPIs.push('VideoEncoder');
        if (!('AudioDecoder' in window)) missingAPIs.push('AudioDecoder');
        if (!('AudioEncoder' in window)) missingAPIs.push('AudioEncoder');
        
        if (missingAPIs.length > 0) {
            this.showError(`您的浏览器不支持以下 WebCodecs API: ${missingAPIs.join(', ')}，请使用 Chrome 108+ 或 Edge 108+`);
            this.startBtn.disabled = true;
        }
    }

    handleFileSelect(event, videoNum) {
        const file = event.target.files[0];
        if (file) {
            this.handleFile(file, videoNum);
        }
    }

    async handleFile(file, videoNum) {
        if (file.type !== 'video/mp4') {
            this.showError('请上传 MP4 格式的视频文件');
            return;
        }

        try {
            const info = await this.parseMP4Info(file);
            
            if (videoNum === 1) {
                this.video1File = file;
                this.video1Info = info;
                this.fileName1.textContent = file.name;
                const audioInfo = info.audio ? ` | 音频: ${info.audio.sampleRate}Hz ${info.audio.channels}ch` : ' | 无音频';
                this.fileInfo1.textContent = `${info.width}x${info.height} | ${info.duration.toFixed(1)}s | ${info.frameCount} 帧${audioInfo}`;
                this.uploadBox1.classList.add('has-file');
                this.preview1.src = URL.createObjectURL(file);
            } else {
                this.video2File = file;
                this.video2Info = info;
                this.fileName2.textContent = file.name;
                const audioInfo = info.audio ? ` | 音频: ${info.audio.sampleRate}Hz ${info.audio.channels}ch` : ' | 无音频';
                this.fileInfo2.textContent = `${info.width}x${info.height} | ${info.duration.toFixed(1)}s | ${info.frameCount} 帧${audioInfo}`;
                this.uploadBox2.classList.add('has-file');
                this.preview2.src = URL.createObjectURL(file);
            }

            if (this.video1Info && this.video2Info) {
                this.videoPreview.style.display = 'flex';
                if (this.video1Info.width !== this.video2Info.width || 
                    this.video1Info.height !== this.video2Info.height) {
                    this.showError(`两个视频分辨率不一致 (${this.video1Info.width}x${this.video1Info.height} vs ${this.video2Info.width}x${this.video2Info.height})，请使用相同分辨率的视频`);
                    this.startBtn.disabled = true;
                } else {
                    this.startBtn.disabled = false;
                    this.updateStatus('两个视频已就绪，点击"开始拼接"进行处理');
                }
            }
        } catch (error) {
            console.error('解析视频失败:', error);
            this.showError(`解析视频失败: ${error.message}`);
        }
    }

    async parseMP4Info(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const buffer = e.target.result;
                    const mp4boxFile = MP4Box.createFile();
                    
                    buffer.fileStart = 0;
                    mp4boxFile.appendBuffer(buffer);
                    mp4boxFile.flush();
                    
                    const videoTrack = mp4boxFile.getTracks().find(t => t.type === 'video');
                    if (!videoTrack) {
                        reject(new Error('未找到视频轨道'));
                        return;
                    }
                    
                    const audioTrack = mp4boxFile.getTracks().find(t => t.type === 'audio');
                    
                    const info = {
                        width: videoTrack.track_width,
                        height: videoTrack.track_height,
                        duration: videoTrack.duration / videoTrack.timescale,
                        timescale: videoTrack.timescale,
                        frameCount: videoTrack.nb_samples,
                        codec: videoTrack.codec,
                        trackId: videoTrack.id,
                        avcc: videoTrack.avcc
                    };
                    
                    if (audioTrack) {
                        info.audio = {
                            codec: audioTrack.codec,
                            sampleRate: audioTrack.audio.sample_rate,
                            channels: audioTrack.audio.channel_count,
                            timescale: audioTrack.timescale,
                            trackId: audioTrack.id,
                            sampleCount: audioTrack.nb_samples,
                            esds: audioTrack.esds
                        };
                    }
                    
                    resolve(info);
                } catch (error) {
                    reject(error);
                }
            };
            reader.onerror = () => reject(new Error('读取文件失败'));
            reader.readAsArrayBuffer(file);
        });
    }

    async extractMediaSamples(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const buffer = e.target.result;
                    const mp4boxFile = MP4Box.createFile();
                    
                    buffer.fileStart = 0;
                    mp4boxFile.appendBuffer(buffer);
                    mp4boxFile.flush();
                    
                    const videoTrack = mp4boxFile.getTracks().find(t => t.type === 'video');
                    if (!videoTrack) {
                        reject(new Error('未找到视频轨道'));
                        return;
                    }
                    
                    const videoSamples = [];
                    const videoTrak = mp4boxFile.getTrackById(videoTrack.id);
                    for (const sample of videoTrak.samples) {
                        const data = new Uint8Array(sample.size);
                        let offset = 0;
                        for (const buf of sample.data) {
                            data.set(new Uint8Array(buf), offset);
                            offset += buf.byteLength;
                        }
                        videoSamples.push({
                            data: data,
                            duration: sample.duration,
                            dts: sample.dts,
                            pts: sample.pts,
                            is_sync: sample.is_sync
                        });
                    }
                    
                    const result = {
                        video: {
                            samples: videoSamples,
                            info: {
                                width: videoTrack.track_width,
                                height: videoTrack.track_height,
                                timescale: videoTrack.timescale,
                                codec: videoTrack.codec,
                                avcc: videoTrack.avcc
                            }
                        },
                        audio: null
                    };
                    
                    const audioTrack = mp4boxFile.getTracks().find(t => t.type === 'audio');
                    if (audioTrack) {
                        const audioSamples = [];
                        const audioTrak = mp4boxFile.getTrackById(audioTrack.id);
                        for (const sample of audioTrak.samples) {
                            const data = new Uint8Array(sample.size);
                            let offset = 0;
                            for (const buf of sample.data) {
                                data.set(new Uint8Array(buf), offset);
                                offset += buf.byteLength;
                            }
                            audioSamples.push({
                                data: data,
                                duration: sample.duration,
                                dts: sample.dts,
                                pts: sample.pts,
                                is_sync: sample.is_sync
                            });
                        }
                        result.audio = {
                            samples: audioSamples,
                            info: {
                                codec: audioTrack.codec,
                                sampleRate: audioTrack.audio.sample_rate,
                                channels: audioTrack.audio.channel_count,
                                timescale: audioTrack.timescale,
                                esds: audioTrack.esds
                            }
                        };
                    }
                    
                    resolve(result);
                } catch (error) {
                    reject(error);
                }
            };
            reader.onerror = () => reject(new Error('读取文件失败'));
            reader.readAsArrayBuffer(file);
        });
    }

    updateStatus(message) {
        this.statusContent.innerHTML = `<div>${message}</div>`;
    }

    addStatus(message) {
        const div = document.createElement('div');
        div.textContent = message;
        this.statusContent.appendChild(div);
    }

    showError(message) {
        const div = document.createElement('div');
        div.className = 'error';
        div.textContent = `❌ ${message}`;
        this.statusContent.appendChild(div);
    }

    showSuccess(message) {
        const div = document.createElement('div');
        div.className = 'success';
        div.textContent = `✅ ${message}`;
        this.statusContent.appendChild(div);
    }

    showProgress(percent) {
        this.progressBar.style.display = 'block';
        this.progressFill.style.width = `${percent}%`;
    }

    async startProcessing() {
        this.startBtn.disabled = true;
        this.downloadBtn.disabled = true;
        this.progressBar.style.display = 'block';
        this.progressFill.style.width = '0%';
        this.statusContent.innerHTML = '';
        
        try {
            const speed = this.playbackSpeed;
            this.addStatus(`⚡ 播放速度: ${speed}x`);
            this.addStatus('📥 正在提取视频和音频样本数据...');
            const [data1, data2] = await Promise.all([
                this.extractMediaSamples(this.video1File),
                this.extractMediaSamples(this.video2File)
            ]);
            this.showProgress(5);
            
            const hasAudio = data1.audio && data2.audio;
            this.addStatus(`🎞️  视频1: ${data1.video.samples.length} 帧, 视频2: ${data2.video.samples.length} 帧`);
            if (hasAudio) {
                this.addStatus(`🔊 音频1: ${data1.audio.samples.length} 样本, 音频2: ${data2.audio.samples.length} 样本`);
            } else {
                this.addStatus('⚠️  检测到至少一个视频无音频轨道，输出视频将不包含音频');
            }
            this.showProgress(10);
            
            this.addStatus('🔍 正在配置解码器...');
            const videoDecoderConfig = this.getVideoDecoderConfig(data1.video.info);
            const videoSupported = await VideoDecoder.isConfigSupported(videoDecoderConfig);
            if (!videoSupported.supported) {
                throw new Error(`不支持的视频编码格式: ${data1.video.info.codec}`);
            }
            this.showProgress(15);
            
            this.addStatus('📺 正在解码视频 1...');
            this.decodedVideoFrames1 = await this.decodeVideo(data1.video.samples, data1.video.info, (p) => this.showProgress(15 + p * 0.18));
            
            this.addStatus('📺 正在解码视频 2...');
            this.decodedVideoFrames2 = await this.decodeVideo(data2.video.samples, data2.video.info, (p) => this.showProgress(33 + p * 0.18));
            
            let decodedAudio1 = [];
            let decodedAudio2 = [];
            let audioInfo = null;
            
            if (hasAudio) {
                this.addStatus('🎵 正在解码音频 1...');
                decodedAudio1 = await this.decodeAudio(data1.audio.samples, data1.audio.info, (p) => this.showProgress(51 + p * 0.07));
                
                this.addStatus('🎵 正在解码音频 2...');
                decodedAudio2 = await this.decodeAudio(data2.audio.samples, data2.audio.info, (p) => this.showProgress(58 + p * 0.07));
                
                audioInfo = data1.audio.info;
            }
            this.showProgress(65);
            
            this.addStatus(`🔗 拼接视频帧: ${this.decodedVideoFrames1.length} + ${this.decodedVideoFrames2.length} = ${this.decodedVideoFrames1.length + this.decodedVideoFrames2.length} 帧`);
            let allVideoFrames = [...this.decodedVideoFrames1, ...this.decodedVideoFrames2];
            
            let allAudioData = [];
            if (hasAudio) {
                const audioDuration1 = data1.video.samples.length * (1000000 / (data1.video.info.timescale / data1.video.samples[0].duration));
                this.addStatus(`🔗 拼接音频数据，时间偏移: ${(audioDuration1 / 1000000).toFixed(3)}s`);
                allAudioData = this.concatAudioData(decodedAudio1, decodedAudio2, audioInfo.sampleRate);
                this.addStatus(`🔊 拼接后音频样本数: ${allAudioData.length}`);
            }
            this.showProgress(70);
            
            if (speed !== 1) {
                this.addStatus(`⚡ 应用 ${speed}x 倍速滤镜...`);
                const originalVideoCount = allVideoFrames.length;
                const originalAudioCount = allAudioData.length;
                
                allVideoFrames = this.applySpeedToVideoFrames(allVideoFrames, speed);
                
                if (hasAudio) {
                    allAudioData = this.applySpeedToAudioData(allAudioData, speed);
                }
                
                this.addStatus(`📊 视频帧: ${originalVideoCount} → ${allVideoFrames.length} 帧`);
                if (hasAudio) {
                    this.addStatus(`📊 音频样本: ${originalAudioCount} → ${allAudioData.length} 个`);
                }
            }
            this.showProgress(75);
            
            this.addStatus('⚙️  正在编码拼接后的视频...');
            const fps = data1.video.info.timescale / (data1.video.samples[0]?.duration || 1);
            const effectiveFps = fps * speed;
            const videoEncoderConfig = this.getVideoEncoderConfig(data1.video.info, effectiveFps);
            const videoEncoderSupported = await VideoEncoder.isConfigSupported(videoEncoderConfig);
            if (!videoEncoderSupported.supported) {
                throw new Error('视频编码器配置不支持');
            }
            this.encodedVideoChunks = await this.encodeVideo(allVideoFrames, videoEncoderConfig, (p) => this.showProgress(75 + p * 0.12));
            this.showProgress(87);
            
            if (hasAudio) {
                this.addStatus('⚙️  正在编码拼接后的音频...');
                const audioEncoderConfig = this.getAudioEncoderConfig(audioInfo);
                const audioEncoderSupported = await AudioEncoder.isConfigSupported(audioEncoderConfig);
                if (!audioEncoderSupported.supported) {
                    this.addStatus('⚠️  音频编码器配置不支持，尝试使用 AAC...');
                    audioEncoderConfig.codec = 'mp4a.40.2';
                }
                this.encodedAudioChunks = await this.encodeAudio(allAudioData, audioEncoderConfig, (p) => this.showProgress(87 + p * 0.08));
            }
            this.showProgress(95);
            
            this.addStatus('📦 正在封装为 MP4...');
            this.muxedBuffer = await this.muxToMP4(
                this.encodedVideoChunks, 
                data1.video.info, 
                effectiveFps,
                hasAudio ? this.encodedAudioChunks : null,
                audioInfo,
                speed
            );
            this.showProgress(100);
            
            const totalDuration = allVideoFrames.length / effectiveFps;
            this.showSuccess(`处理完成！总帧数: ${allVideoFrames.length}, 总时长: ${totalDuration.toFixed(1)}s, 播放速度: ${speed}x${hasAudio ? ' (含音频)' : ''}`);
            this.downloadBtn.disabled = false;
            
            allVideoFrames.forEach(frame => frame.close());
            allAudioData.forEach(data => {
                try { data.close(); } catch (e) {}
            });
            
        } catch (error) {
            console.error('处理失败:', error);
            this.showError(`处理失败: ${error.message}`);
        } finally {
            this.startBtn.disabled = false;
            this.cleanupFrames();
        }
    }

    getVideoDecoderConfig(info) {
        const config = {
            codec: info.codec.startsWith('avc1') ? info.codec : 'avc1.42E01E',
            codedWidth: info.width,
            codedHeight: info.height
        };
        
        if (info.avcc) {
            config.description = this.getAVCCDescription(info.avcc);
        }
        
        return config;
    }

    getAudioDecoderConfig(info) {
        const config = {
            codec: info.codec.startsWith('mp4a') ? info.codec : 'mp4a.40.2',
            sampleRate: info.sampleRate,
            numberOfChannels: info.channels
        };
        
        if (info.esds) {
            config.description = this.getAudioSpecificConfig(info.esds);
        }
        
        return config;
    }

    getAudioSpecificConfig(esdsBox) {
        const esds = new DataView(esdsBox.buffer, esdsBox.byteOffset, esdsBox.byteLength);
        let offset = 0;
        
        while (offset < esds.byteLength) {
            const tag = esds.getUint8(offset++);
            let length = 0;
            for (let i = 0; i < 4; i++) {
                const b = esds.getUint8(offset++);
                length = (length << 7) | (b & 0x7F);
                if (!(b & 0x80)) break;
            }
            
            if (tag === 0x04) {
                offset += 4;
                const data = new Uint8Array(esdsBox.buffer, esdsBox.byteOffset + offset, length - 4);
                return data.buffer;
            }
            
            offset += length;
        }
        
        return null;
    }

    getAVCCDescription(avccBox) {
        const stream = new DataView(avccBox.buffer, avccBox.byteOffset, avccBox.byteLength);
        let offset = 0;
        
        const configurationVersion = stream.getUint8(offset++);
        const AVCProfileIndication = stream.getUint8(offset++);
        const profile_compatibility = stream.getUint8(offset++);
        const AVCLevelIndication = stream.getUint8(offset++);
        const lengthSizeMinusOne = stream.getUint8(offset++) & 0x03;
        const numOfSequenceParameterSets = stream.getUint8(offset++) & 0x1F;
        
        const arrays = [];
        
        for (let i = 0; i < numOfSequenceParameterSets; i++) {
            const spsLength = stream.getUint16(offset);
            offset += 2;
            const sps = new Uint8Array(avccBox.buffer, avccBox.byteOffset + offset, spsLength);
            arrays.push(new Uint8Array([0x00, 0x00, 0x00, 0x01]));
            arrays.push(sps);
            offset += spsLength;
        }
        
        const numOfPictureParameterSets = stream.getUint8(offset++);
        for (let i = 0; i < numOfPictureParameterSets; i++) {
            const ppsLength = stream.getUint16(offset);
            offset += 2;
            const pps = new Uint8Array(avccBox.buffer, avccBox.byteOffset + offset, ppsLength);
            arrays.push(new Uint8Array([0x00, 0x00, 0x00, 0x01]));
            arrays.push(pps);
            offset += ppsLength;
        }
        
        let totalLength = 0;
        arrays.forEach(arr => totalLength += arr.length);
        const result = new Uint8Array(totalLength);
        offset = 0;
        arrays.forEach(arr => {
            result.set(arr, offset);
            offset += arr.length;
        });
        
        return result.buffer;
    }

    async decodeVideo(samples, info, onProgress) {
        return new Promise((resolve, reject) => {
            const frames = [];
            let decodeCount = 0;
            const totalSamples = samples.length;
            
            const decoder = new VideoDecoder({
                output: (frame) => {
                    frames.push(frame);
                    decodeCount++;
                    if (decodeCount % 10 === 0) {
                        onProgress((decodeCount / totalSamples) * 100);
                    }
                },
                error: (error) => {
                    reject(new Error(`视频解码错误: ${error.message}`));
                }
            });
            
            decoder.configure(this.getVideoDecoderConfig(info));
            
            samples.forEach((sample, index) => {
                const chunk = new EncodedVideoChunk({
                    type: sample.is_sync ? 'key' : 'delta',
                    timestamp: (sample.pts * 1000000) / info.timescale,
                    duration: (sample.duration * 1000000) / info.timescale,
                    data: this.avccToAnnexB(sample.data)
                });
                decoder.decode(chunk);
            });
            
            decoder.flush().then(() => {
                decoder.close();
                onProgress(100);
                resolve(frames);
            }).catch(reject);
        });
    }

    async decodeAudio(samples, info, onProgress) {
        return new Promise((resolve, reject) => {
            const audioDataArray = [];
            let decodeCount = 0;
            const totalSamples = samples.length;
            
            const decoder = new AudioDecoder({
                output: (audioData) => {
                    audioDataArray.push(audioData);
                    decodeCount++;
                    if (decodeCount % 10 === 0) {
                        onProgress((decodeCount / totalSamples) * 100);
                    }
                },
                error: (error) => {
                    reject(new Error(`音频解码错误: ${error.message}`));
                }
            });
            
            decoder.configure(this.getAudioDecoderConfig(info));
            
            samples.forEach((sample, index) => {
                const chunk = new EncodedAudioChunk({
                    type: 'key',
                    timestamp: (sample.pts * 1000000) / info.timescale,
                    duration: (sample.duration * 1000000) / info.timescale,
                    data: sample.data
                });
                decoder.decode(chunk);
            });
            
            decoder.flush().then(() => {
                decoder.close();
                onProgress(100);
                resolve(audioDataArray);
            }).catch(reject);
        });
    }

    concatAudioData(audioData1, audioData2, sampleRate) {
        const result = [];
        let currentTime = 0;
        
        for (const audioData of audioData1) {
            result.push(audioData);
            currentTime += audioData.duration;
        }
        
        for (const audioData of audioData2) {
            const newAudioData = new AudioData({
                format: audioData.format,
                sampleRate: audioData.sampleRate,
                numberOfFrames: audioData.numberOfFrames,
                numberOfChannels: audioData.numberOfChannels,
                timestamp: currentTime,
                data: audioData
            });
            result.push(newAudioData);
            currentTime += audioData.duration;
        }
        
        return result;
    }

    applySpeedToVideoFrames(frames, speed) {
        if (speed === 1) return frames;
        
        const result = [];
        const frameCount = frames.length;
        
        if (speed > 1) {
            const dropRate = speed - 1;
            for (let i = 0; i < frameCount; i++) {
                const shouldKeep = (i % Math.ceil(speed)) === 0;
                if (shouldKeep) {
                    result.push(frames[i]);
                } else {
                    frames[i].close();
                }
            }
        } else {
            const duplicateTimes = Math.round(1 / speed);
            for (let i = 0; i < frameCount; i++) {
                for (let j = 0; j < duplicateTimes; j++) {
                    if (j === 0) {
                        result.push(frames[i]);
                    } else {
                        const newFrame = new VideoFrame(frames[i], {
                            timestamp: frames[i].timestamp
                        });
                        result.push(newFrame);
                    }
                }
            }
        }
        
        return result;
    }

    applySpeedToAudioData(audioDataArray, speed) {
        if (speed === 1 || audioDataArray.length === 0) return audioDataArray;
        
        const sampleRate = audioDataArray[0].sampleRate;
        const result = [];
        
        if (speed > 1) {
            for (let i = 0; i < audioDataArray.length; i++) {
                const shouldKeep = (i % Math.ceil(speed)) === 0;
                if (shouldKeep) {
                    result.push(audioDataArray[i]);
                } else {
                    audioDataArray[i].close();
                }
            }
        } else {
            const duplicateTimes = Math.round(1 / speed);
            for (let i = 0; i < audioDataArray.length; i++) {
                for (let j = 0; j < duplicateTimes; j++) {
                    if (j === 0) {
                        result.push(audioDataArray[i]);
                    } else {
                        const newAudioData = new AudioData({
                            format: audioDataArray[i].format,
                            sampleRate: audioDataArray[i].sampleRate,
                            numberOfFrames: audioDataArray[i].numberOfFrames,
                            numberOfChannels: audioDataArray[i].numberOfChannels,
                            timestamp: audioDataArray[i].timestamp,
                            data: audioDataArray[i]
                        });
                        result.push(newAudioData);
                    }
                }
            }
        }
        
        return result;
    }

    avccToAnnexB(data) {
        const result = [];
        let offset = 0;
        
        while (offset < data.length) {
            const length = (data[offset] << 24) | (data[offset + 1] << 16) | (data[offset + 2] << 8) | data[offset + 3];
            offset += 4;
            
            result.push(0x00, 0x00, 0x00, 0x01);
            
            for (let i = 0; i < length; i++) {
                result.push(data[offset + i]);
            }
            offset += length;
        }
        
        return new Uint8Array(result);
    }

    annexBToAVCC(data) {
        const result = [];
        let offset = 0;
        
        while (offset < data.length) {
            while (offset < data.length && data[offset] === 0x00) {
                offset++;
            }
            if (offset >= data.length) break;
            
            if (data[offset] !== 0x01) {
                offset++;
                continue;
            }
            offset++;
            
            let nextStart = offset;
            while (nextStart < data.length) {
                if (data[nextStart] === 0x00 && data[nextStart + 1] === 0x00 && 
                    data[nextStart + 2] === 0x00 && data[nextStart + 3] === 0x01) {
                    break;
                }
                if (data[nextStart] === 0x00 && data[nextStart + 1] === 0x00 && 
                    data[nextStart + 2] === 0x01) {
                    break;
                }
                nextStart++;
            }
            
            const nalLength = nextStart - offset;
            result.push((nalLength >> 24) & 0xFF);
            result.push((nalLength >> 16) & 0xFF);
            result.push((nalLength >> 8) & 0xFF);
            result.push(nalLength & 0xFF);
            
            for (let i = 0; i < nalLength; i++) {
                result.push(data[offset + i]);
            }
            offset = nextStart;
        }
        
        return new Uint8Array(result);
    }

    getVideoEncoderConfig(info, fps) {
        return {
            codec: 'avc1.42E01E',
            width: info.width,
            height: info.height,
            bitrate: 5000000,
            framerate: fps,
            hardwareAcceleration: 'prefer-software'
        };
    }

    getAudioEncoderConfig(info) {
        return {
            codec: 'mp4a.40.2',
            sampleRate: info.sampleRate,
            numberOfChannels: info.channels,
            bitrate: 128000
        };
    }

    async encodeVideo(frames, config, onProgress) {
        return new Promise((resolve, reject) => {
            const chunks = [];
            let encodeCount = 0;
            const totalFrames = frames.length;
            let firstKeyFrameReceived = false;
            
            const encoder = new VideoEncoder({
                output: (chunk) => {
                    if (!firstKeyFrameReceived) {
                        if (chunk.type === 'key') {
                            firstKeyFrameReceived = true;
                            chunks.push(chunk);
                        }
                    } else {
                        chunks.push(chunk);
                    }
                    encodeCount++;
                    if (encodeCount % 10 === 0) {
                        onProgress((encodeCount / totalFrames) * 100);
                    }
                },
                error: (error) => {
                    reject(new Error(`视频编码错误: ${error.message}`));
                }
            });
            
            encoder.configure(config);
            
            const frameInterval = 1000000 / config.framerate;
            let timestamp = 0;
            
            frames.forEach((frame, index) => {
                const newFrame = new VideoFrame(frame, {
                    timestamp: timestamp
                });
                
                const isKeyFrame = index % 30 === 0;
                encoder.encode(newFrame, { keyFrame: isKeyFrame });
                
                timestamp += frameInterval;
                newFrame.close();
            });
            
            encoder.flush().then(() => {
                encoder.close();
                onProgress(100);
                resolve(chunks);
            }).catch(reject);
        });
    }

    async encodeAudio(audioDataArray, config, onProgress) {
        return new Promise((resolve, reject) => {
            const chunks = [];
            let encodeCount = 0;
            const totalCount = audioDataArray.length;
            
            const encoder = new AudioEncoder({
                output: (chunk) => {
                    chunks.push(chunk);
                    encodeCount++;
                    if (encodeCount % 10 === 0) {
                        onProgress((encodeCount / totalCount) * 100);
                    }
                },
                error: (error) => {
                    reject(new Error(`音频编码错误: ${error.message}`));
                }
            });
            
            encoder.configure(config);
            
            audioDataArray.forEach((audioData) => {
                encoder.encode(audioData);
            });
            
            encoder.flush().then(() => {
                encoder.close();
                onProgress(100);
                resolve(chunks);
            }).catch(reject);
        });
    }

    async muxToMP4(videoChunks, videoInfo, fps, audioChunks, audioInfo, speed = 1) {
        return new Promise((resolve, reject) => {
            try {
                const mp4boxFile = MP4Box.createFile();
                mp4boxFile.setFtyp('isom', 0x200, ['isom', 'iso2', 'avc1', 'mp41']);
                
                const videoTimescale = Math.round(fps);
                const videoDuration = videoChunks.length * (videoTimescale / fps);
                
                let sps = null;
                let pps = null;
                
                for (const chunk of videoChunks) {
                    if (chunk.type === 'key') {
                        const data = new Uint8Array(chunk.byteLength);
                        chunk.copyTo(data);
                        const annexB = this.avccToAnnexB(data);
                        
                        const nalus = this.parseAnnexB(annexB);
                        for (const nalu of nalus) {
                            const nalType = nalu[0] & 0x1F;
                            if (nalType === 7 && !sps) {
                                sps = nalu.slice();
                            } else if (nalType === 8 && !pps) {
                                pps = nalu.slice();
                            }
                        }
                        
                        if (sps && pps) break;
                    }
                }
                
                if (!sps || !pps) {
                    throw new Error('无法提取 SPS/PPS 数据');
                }
                
                const avccBox = this.createAVCCBox(sps, pps);
                
                const videoTrackId = mp4boxFile.addTrack({
                    type: 'video',
                    width: videoInfo.width,
                    height: videoInfo.height,
                    timescale: videoTimescale,
                    duration: videoDuration,
                    codec: 'avc1',
                    avcc: avccBox,
                    language: 'und'
                });
                
                let videoSampleDuration = Math.round(videoTimescale / fps);
                let currentVideoDts = 0;
                
                for (const chunk of videoChunks) {
                    const data = new Uint8Array(chunk.byteLength);
                    chunk.copyTo(data);
                    
                    const avccData = this.ensureAVCCFormat(data);
                    
                    mp4boxFile.addSample(videoTrackId, avccData, {
                        duration: videoSampleDuration,
                        dts: currentVideoDts,
                        cts: 0,
                        is_sync: chunk.type === 'key'
                    });
                    
                    currentVideoDts += videoSampleDuration;
                }
                
                if (audioChunks && audioChunks.length > 0 && audioInfo) {
                    const audioTimescale = audioInfo.sampleRate;
                    
                    let audioDesc = null;
                    for (const chunk of audioChunks) {
                        if (chunk.byteLength > 0) {
                            const data = new Uint8Array(chunk.byteLength);
                            chunk.copyTo(data);
                            if (data[0] === 0xFF && (data[1] & 0xF0) === 0xF0) {
                                audioDesc = this.createAudioSpecificConfigFromADTS(data);
                                break;
                            }
                        }
                    }
                    
                    if (!audioDesc) {
                        audioDesc = this.createDefaultAudioSpecificConfig(audioInfo);
                    }
                    
                    const audioDuration = currentVideoDts * (audioTimescale / videoTimescale);
                    
                    const audioTrackId = mp4boxFile.addTrack({
                        type: 'audio',
                        timescale: audioTimescale,
                        duration: audioDuration,
                        codec: 'mp4a',
                        channel_count: audioInfo.channels,
                        samplerate: audioInfo.sampleRate,
                        esds: audioDesc,
                        language: 'und'
                    });
                    
                    let currentAudioDts = 0;
                    const samplesPerFrame = 1024;
                    
                    for (const chunk of audioChunks) {
                        const data = new Uint8Array(chunk.byteLength);
                        chunk.copyTo(data);
                        
                        const audioData = this.stripADTSHeader(data);
                        
                        mp4boxFile.addSample(audioTrackId, audioData, {
                            duration: samplesPerFrame,
                            dts: currentAudioDts,
                            cts: 0,
                            is_sync: true
                        });
                        
                        currentAudioDts += samplesPerFrame;
                    }
                    
                    while (currentAudioDts < audioDuration) {
                        const silenceFrame = new Uint8Array(2);
                        silenceFrame[0] = 0x00;
                        silenceFrame[1] = 0x00;
                        mp4boxFile.addSample(audioTrackId, silenceFrame, {
                            duration: samplesPerFrame,
                            dts: currentAudioDts,
                            cts: 0,
                            is_sync: true
                        });
                        currentAudioDts += samplesPerFrame;
                    }
                }
                
                const outputBuffer = mp4boxFile.write();
                resolve(new Uint8Array(outputBuffer));
            } catch (error) {
                reject(error);
            }
        });
    }

    createAudioSpecificConfigFromADTS(adtsData) {
        const profile = ((adtsData[2] & 0xC0) >> 6) + 1;
        const sampleRateIndex = (adtsData[2] & 0x3C) >> 2;
        const channelConfig = ((adtsData[2] & 0x01) << 2) | ((adtsData[3] & 0xC0) >> 6);
        
        const audioSpecificConfig = new Uint8Array(2);
        audioSpecificConfig[0] = (profile << 3) | (sampleRateIndex >> 1);
        audioSpecificConfig[1] = ((sampleRateIndex & 0x01) << 7) | (channelConfig << 3);
        
        return this.createESDSBox(audioSpecificConfig);
    }

    createDefaultAudioSpecificConfig(audioInfo) {
        const sampleRates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
        let sampleRateIndex = sampleRates.indexOf(audioInfo.sampleRate);
        if (sampleRateIndex === -1) sampleRateIndex = 4;
        
        const profile = 2;
        const channelConfig = audioInfo.channels;
        
        const audioSpecificConfig = new Uint8Array(2);
        audioSpecificConfig[0] = (profile << 3) | (sampleRateIndex >> 1);
        audioSpecificConfig[1] = ((sampleRateIndex & 0x01) << 7) | (channelConfig << 3);
        
        return this.createESDSBox(audioSpecificConfig);
    }

    createESDSBox(audioSpecificConfig) {
        const esds = [];
        
        esds.push(0x00);
        
        esds.push(0x03);
        const esDesc = [0x00, 0x01, 0x00, 0x04, 0x80, 0x80, 0x80];
        
        esds.push(0x04);
        const decConfig = [0x40, 0x15, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00];
        
        esds.push(0x05);
        const audioConfigLen = audioSpecificConfig.length;
        
        let totalLength = esDesc.length + decConfig.length + audioConfigLen + 3;
        
        esds.push(0x80, 0x80, 0x80, totalLength);
        esds.push(...esDesc);
        esds.push(...decConfig);
        esds.push(0x80, 0x80, 0x80, audioConfigLen);
        for (let i = 0; i < audioConfigLen; i++) {
            esds.push(audioSpecificConfig[i]);
        }
        
        esds.push(0x06);
        esds.push(0x80, 0x80, 0x80, 0x01, 0x02);
        
        return new Uint8Array(esds);
    }

    stripADTSHeader(data) {
        if (data.length < 7) return data;
        
        if (data[0] === 0xFF && (data[1] & 0xF0) === 0xF0) {
            const protectionAbsent = (data[1] & 0x01) === 1;
            const headerLength = protectionAbsent ? 7 : 9;
            return data.slice(headerLength);
        }
        
        return data;
    }

    parseAnnexB(data) {
        const nalus = [];
        let offset = 0;
        
        while (offset < data.length - 4) {
            if (data[offset] === 0x00 && data[offset + 1] === 0x00 && 
                data[offset + 2] === 0x00 && data[offset + 3] === 0x01) {
                offset += 4;
                let start = offset;
                
                while (offset < data.length - 4) {
                    if (data[offset] === 0x00 && data[offset + 1] === 0x00 && 
                        data[offset + 2] === 0x00 && data[offset + 3] === 0x01) {
                        break;
                    }
                    offset++;
                }
                
                nalus.push(data.slice(start, offset));
            } else {
                offset++;
            }
        }
        
        return nalus;
    }

    createAVCCBox(sps, pps) {
        const avcc = [];
        
        avcc.push(0x01);
        avcc.push(sps[1]);
        avcc.push(sps[2]);
        avcc.push(sps[3]);
        avcc.push(0xFF);
        avcc.push(0xE1);
        
        avcc.push((sps.length >> 8) & 0xFF);
        avcc.push(sps.length & 0xFF);
        for (let i = 0; i < sps.length; i++) {
            avcc.push(sps[i]);
        }
        
        avcc.push(0x01);
        
        avcc.push((pps.length >> 8) & 0xFF);
        avcc.push(pps.length & 0xFF);
        for (let i = 0; i < pps.length; i++) {
            avcc.push(pps[i]);
        }
        
        return new Uint8Array(avcc);
    }

    ensureAVCCFormat(data) {
        const isAnnexB = data[0] === 0x00 && data[1] === 0x00 && 
                        (data[2] === 0x01 || (data[2] === 0x00 && data[3] === 0x01));
        
        if (isAnnexB) {
            return this.annexBToAVCC(data);
        }
        
        return data;
    }

    cleanupFrames() {
        this.decodedVideoFrames1.forEach(frame => {
            try { frame.close(); } catch (e) {}
        });
        this.decodedVideoFrames2.forEach(frame => {
            try { frame.close(); } catch (e) {}
        });
        this.decodedAudioData1.forEach(data => {
            try { data.close(); } catch (e) {}
        });
        this.decodedAudioData2.forEach(data => {
            try { data.close(); } catch (e) {}
        });
        this.decodedVideoFrames1 = [];
        this.decodedVideoFrames2 = [];
        this.decodedAudioData1 = [];
        this.decodedAudioData2 = [];
    }

    downloadResult() {
        if (!this.muxedBuffer) {
            this.showError('没有可下载的视频');
            return;
        }
        
        const blob = new Blob([this.muxedBuffer], { type: 'video/mp4' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `concatenated_${Date.now()}.mp4`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        
        this.showSuccess('视频已开始下载');
    }
}

document.addEventListener('DOMContentLoaded', () => {
    new VideoConcatApp();
});
