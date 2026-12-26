using System;
using UnityEngine;

[DisallowMultipleComponent]
[RequireComponent(typeof(AudioSource))]
public sealed class FlightAudio : MonoBehaviour
{
    volatile FlightMix mix;
    AudioClip carrier;
    AudioSource output;

    void Awake()
    {
        var data = Resources.Load<TextAsset>("FlightBank");
        if (!data)
        {
            Debug.LogError("Missing FlightBank.bytes. Run node Tools/audio/bank.mjs.");
            return;
        }
        int rate = Math.Max(8000, AudioSettings.outputSampleRate);
        mix = new FlightMix(data.bytes, rate);
        output = GetComponent<AudioSource>();
        output.playOnAwake = false;
        output.loop = true;
        output.spatialBlend = 0;
        output.priority = 0;
        carrier = AudioClip.Create("Flight bus", rate, 2, rate, false);
        output.clip = carrier;
        output.Play();
    }

    public void Select(int id,bool musicOnly=false) => mix?.Select(id,musicOnly);
    public void Opening() => mix?.Opening();
    public void Menu(int location) => mix?.Menu(location);
    public void Radio(bool active) => mix?.Radio(active);
    public void Dispatch(int sender,float level) => mix?.Dispatch(sender,level);
    public void Draw(float time, bool boss, float bank) => mix?.Draw(time, boss, bank);
#if UNITY_5_3_OR_NEWER
    // The standalone DSP tests have no dependency on the flight or UI assemblies.
    public void Flight(FlightFrame frame,string route,bool campaign)
    {
        var active = mix;
        if (active == null || frame.status != "playing") return;
        var p = frame.player;
        active.Flight(p.hp,p.x,p.power > 0 ? p.auxiliary : 0,p.weapon,route,frame.sector);
        // Nearby incoming fire matters more than a distant barrage. Keep
        // both the scan and the message to the audio thread bounded.
        int danger = 0;
        if (frame.shots != null) foreach (var shot in frame.shots)
        {
            if (!shot.enemy) continue;
            danger += Math.Abs(shot.x-p.x)<162 && Math.Abs(shot.y-p.y)<250 ? 4 : 1;
            if (danger >= 24) break;
        }
        bool warning = frame.warnings != null && frame.warnings.Length > 0;
        float approach = campaign && !frame.boss && frame.progress > .85f && frame.progress < 1
            ? frame.time*(1-frame.progress)/frame.progress : float.MaxValue;
        active.Battle(danger,warning,approach);
        if (frame.units == null) return;
        foreach (var u in frame.units)
        {
            if (u.grounded || u.fall > 0 || (u.kind != "fighter" && u.kind != "bomber")) continue;
            if (active.Passing(u.id,u.x-p.x,u.y-p.y)) break;
        }
    }
#endif
    public void Phase(int phase) => mix?.Phase(phase);
    public void Sector(int index) => mix?.Sector(index);
    public void Play(string type, float size, float x) => mix?.Play(type, size, x);
    public void Pause(bool paused) => mix?.Pause(paused);
    public void Music(bool enabled) => mix?.Music(enabled);
    public void Levels(float music, float effects) => mix?.Levels(music, effects);

    void OnAudioFilterRead(float[] data, int channels)
    {
        var active = mix;
        if (active != null) active.Render(data, channels);
        else Array.Clear(data, 0, data.Length);
    }

    void OnDestroy()
    {
        mix = null;
        if (output && output.clip == carrier)
        {
            output.Stop();
            output.clip = null;
        }
        if (carrier) Destroy(carrier);
    }
}
