// Local speech only. PCM never leaves the process. Synthesis callbacks populate
// a bounded mono buffer, and the Unity mixer never waits on a producer.
#import <AVFoundation/AVFoundation.h>
#import <os/lock.h>
#import <math.h>

static AVSpeechSynthesizer *radios[2], *current;
static AVSpeechSynthesisVoice *voices[3];
static os_unfair_lock guard = OS_UNFAIR_LOCK_INIT;
static unsigned generation;
static int outputRate, available;
static double cursor, step;
static float pcm[48000*6], pan;
static BOOL pending;

int ERInitialize(int rate) {
    @autoreleasepool {
        if(rate < 8000) return 0;
        outputRate = rate;
        AVSpeechSynthesisVoice *cn = [AVSpeechSynthesisVoice voiceWithLanguage:@"zh-CN"];
        AVSpeechSynthesisVoice *tw = [AVSpeechSynthesisVoice voiceWithLanguage:@"zh-TW"];
        if(![cn.language hasPrefix:@"zh"]) cn = nil;
        if(![tw.language hasPrefix:@"zh"]) tw = nil;
        if(!cn && !tw) return 0;
        voices[0] = cn ?: tw;
        voices[1] = tw ?: cn;
        voices[2] = cn ?: tw;
        // Prime both local voices silently during the opening, never on the audio thread.
        for(int i=0;i<2;i++) {
            radios[i] = [AVSpeechSynthesizer new];
            AVSpeechUtterance *warm=[AVSpeechUtterance speechUtteranceWithString:@"准备"];
            warm.voice=voices[i];
            [radios[i] writeUtterance:warm toBufferCallback:^(AVAudioBuffer *unused) {}];
        }
        return radios[0] && radios[1];
    }
}

void ERCancel(void) {
    os_unfair_lock_lock(&guard);
    generation++;
    available = 0;
    cursor = 0;
    BOOL stop = pending;
    pending = NO;
    os_unfair_lock_unlock(&guard);
    if(stop) [current stopSpeakingAtBoundary:AVSpeechBoundaryImmediate];
}

void ERSpeak(const char *text, int sender, float volume) {
    @autoreleasepool {
        ERCancel();
        if(!radios[0] || sender<0 || sender>2 || !text || !text[0] || !(volume>0)) return;
        NSString *line = [NSString stringWithUTF8String:text];
        if(!line.length) return;
        AVSpeechUtterance *utterance = [AVSpeechUtterance speechUtteranceWithString:line];
        utterance.voice = voices[sender];
        utterance.pitchMultiplier = sender==0 ? .79f : sender==1 ? 1.04f : .94f;
        utterance.rate = sender==0 ? .535f : sender==1 ? .57f : .555f;
        os_unfair_lock_lock(&guard);
        unsigned token = generation;
        pending = YES;
        pan = sender==1 ? -.085f : sender==2 ? .085f : 0;
        os_unfair_lock_unlock(&guard);
        __block float low=0, high=0;
        current=radios[sender==1 ? 1 : 0];
        [current writeUtterance:utterance toBufferCallback:^(AVAudioBuffer *buffer) {
            if(![buffer isKindOfClass:AVAudioPCMBuffer.class]) return;
            AVAudioPCMBuffer *b=(AVAudioPCMBuffer *)buffer;
            int n=(int)b.frameLength;
            os_unfair_lock_lock(&guard);
            if(token!=generation) { os_unfair_lock_unlock(&guard); return; }
            if(n<=1) { pending=NO; os_unfair_lock_unlock(&guard); return; }
            double rate=b.format.sampleRate;
            const float *f=b.floatChannelData ? b.floatChannelData[0] : NULL;
            const int16_t *s=b.int16ChannelData ? b.int16ChannelData[0] : NULL;
            if(rate>0 && (f || s)) {
                step=rate/outputRate*(sender==0 ? .93 : sender==1 ? 1.03 : 1.07);
                int stride=(int)b.stride;
                // Band-limit the dialogue and gently saturate the peaks.
                float hp=1-expf(-6.283185f*230/rate);
                float lp=1-expf(-6.283185f*3400/rate);
                int count=MIN(n,(int)(sizeof(pcm)/sizeof(float))-available);
                for(int i=0;i<count;i++) {
                    float x=f?f[i*stride]:s[i*stride]/32768.f;
                    low+=hp*(x-low);
                    high+=lp*(x-low-high);
                    pcm[available++]=.56f*volume*tanhf(4.2f*high);
                }
            }
            os_unfair_lock_unlock(&guard);
        }];
    }
}

int ERMix(float *data, int samples, int channels) {
    if(!data || channels<1 || !os_unfair_lock_trylock(&guard)) return 0;
    int frames=0;
    for(int i=0;i+channels<=samples && cursor+1<available;i+=channels) {
        int j=(int)cursor;
        float sample=pcm[j]+(pcm[j+1]-pcm[j])*(float)(cursor-j);
        data[i]=fmaxf(-1,fminf(1,data[i]+sample*(1-pan)));
        if(channels>1) data[i+1]=fmaxf(-1,fminf(1,data[i+1]+sample*(1+pan)));
        cursor+=step;
        frames++;
    }
    os_unfair_lock_unlock(&guard);
    return frames;
}
