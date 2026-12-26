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
static BOOL pending, maleVoice;

// The filter runs on the speech producer, never in the Unity audio callback.
typedef struct {
    float low, band, edge, noiseLow, noiseBand, envelope;
    float hp, lp, attack, release, hiss, volume, crackle;
    unsigned seed;
    int age, keyDown, keyUp;
} Receiver;

static float Receive(Receiver *r, float input, int tail) {
    r->seed = r->seed * 1664525u + 1013904223u;
    float noise = (float)(r->seed >> 8) * (2.f / 16777216.f) - 1.f;
    r->noiseLow += r->hp * (noise - r->noiseLow);
    r->noiseBand += r->lp * (noise - r->noiseLow - r->noiseBand);
    // Sporadic ignition crackles with a short decay, not a continuous noise floor.
    if ((r->seed & 8191u) == 0) r->crackle = .079f;
    r->crackle *= 1.f - r->attack;
    r->low += r->hp * (input - r->low);
    r->band += r->lp * (input - r->low - r->band);
    r->edge += r->lp * (r->band - r->edge);
    float level=fabsf(r->band);
    r->envelope += (level > r->envelope ? r->attack : r->release) * (level-r->envelope);
    float voice=.48f*tanhf(5.3f*(r->band+.62f*(r->band-r->edge))/(1.f+2.8f*r->envelope));
    float open=fmaxf(0,1.f-(float)r->age++/r->keyDown);
    float close=tail ? (float)tail/r->keyUp : 1.f;
    float gate=tail ? .23f*close*close : .24f*open*open+r->hiss+r->crackle;
    return r->volume*(voice+gate*r->noiseBand);
}

int ERInitialize(int rate) {
    @autoreleasepool {
        if(rate < 8000) return 0;
        outputRate = rate;
        AVSpeechSynthesisVoice *mandarin = nil;
        for(AVSpeechSynthesisVoice *voice in AVSpeechSynthesisVoice.speechVoices) {
            if(![voice.language isEqualToString:@"zh-CN"] || voice.gender!=AVSpeechSynthesisVoiceGenderMale) continue;
            if(!mandarin || voice.quality>mandarin.quality) mandarin=voice;
        }
        maleVoice=mandarin!=nil;
        if(!mandarin) mandarin=[AVSpeechSynthesisVoice voiceWithLanguage:@"zh-CN"];
        if(![mandarin.language hasPrefix:@"zh"]) return 0;
        for(int i=0;i<3;i++) voices[i]=mandarin;
        NSLog(@"Eagle radio: %@ (%@)",mandarin.name,maleVoice?@"male":@"pitch fallback");
        // Prime both local synthesizers silently during the opening, never on the audio thread.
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
        utterance.pitchMultiplier = (maleVoice ? 1.f : .68f)*(sender==0 ? .89f : sender==1 ? 1.06f : .98f);
        utterance.rate = sender==0 ? .54f : sender==1 ? .585f : .565f;
        os_unfair_lock_lock(&guard);
        unsigned token = generation;
        pending = YES;
        pan = sender==1 ? -.085f : sender==2 ? .085f : 0;
        os_unfair_lock_unlock(&guard);
        __block Receiver receiver={.seed=token*2654435761u+sender,.volume=volume};
        current=radios[sender==1 ? 1 : 0];
        [current writeUtterance:utterance toBufferCallback:^(AVAudioBuffer *buffer) {
            if(![buffer isKindOfClass:AVAudioPCMBuffer.class]) return;
            AVAudioPCMBuffer *b=(AVAudioPCMBuffer *)buffer;
            int n=(int)b.frameLength;
            os_unfair_lock_lock(&guard);
            if(token!=generation) { os_unfair_lock_unlock(&guard); return; }
            if(n<=1) {
                if(pending && available>0)
                    for(int t=receiver.keyUp;t>0 && available<48000*6;t--)
                        pcm[available++]=Receive(&receiver,0,t);
                pending=NO;
                os_unfair_lock_unlock(&guard);
                return;
            }
            double rate=b.format.sampleRate;
            const float *f=b.floatChannelData ? b.floatChannelData[0] : NULL;
            const int16_t *s=b.int16ChannelData ? b.int16ChannelData[0] : NULL;
            if(rate>0 && (f || s)) {
                step=rate/outputRate*(maleVoice?1.:.92);
                int stride=(int)b.stride;
                if(available==0) {
                    receiver.hp=1-expf(-6.283185f*(sender==0?320:420)/rate);
                    receiver.lp=1-expf(-6.283185f*(sender==2?2350:2900)/rate);
                    receiver.attack=1-expf(-1.f/(rate*.004));
                    receiver.release=1-expf(-1.f/(rate*.065));
                    receiver.hiss=sender==0?.026f:sender==1?.039f:.052f;
                    receiver.keyDown=(int)(rate*.055);
                    receiver.keyUp=(int)(rate*.115);
                    for(int t=0;t<receiver.keyDown && available<48000*6;t++) pcm[available++]=Receive(&receiver,0,0);
                }
                int count=MIN(n,(int)(sizeof(pcm)/sizeof(float))-available);
                for(int i=0;i<count;i++) {
                    float x=f?f[i*stride]:s[i*stride]/32768.f;
                    pcm[available++]=Receive(&receiver,x,0);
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
