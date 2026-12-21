using System.Collections.Generic;
using UnityEngine;

// Look up movable parts once, including name-duplicated propellers on multi-engine aircraft.
public sealed class FlightPose : MonoBehaviour
{
  internal readonly List<Transform> props = new List<Transform>();
  internal readonly List<MeshRenderer> surfaces = new List<MeshRenderer>();
  internal float roll,pitch,yaw;
  internal Transform turret;
  internal Transform rotor, rack, scanner, fanL, fanR, stepL, stepR, hull;
  internal GameObject missile, left, right, guard, plate;
  internal MeshRenderer trace;
  internal bool hit;
  internal float tone;
  internal Vector2 impact;
  MeshRenderer port, starboard;
  Vector3 portRest, starboardRest;
  bool deckGuns;

  public bool HasBatteries => port && starboard;

  // The 60-degree flight camera projects a vertical screen unit along this axis.
  // Start at the authored socket each time, so banking and reuse never accumulate drift.
  static readonly Vector3 screenDown = new Vector3(0, -.5f, -.8660254f);
  float BatteryHeight(float x, float angle) => deckGuns ? -19 : 6 - angle * x;

  void Align(Transform joint, Vector3 rest, Vector3 origin, float x, float angle)
  {
    Vector3 offset = joint.parent.TransformPoint(rest) - origin;
    float dy = BatteryHeight(x,angle) - Vector3.Dot(offset, screenDown);
    offset.x = x;
    joint.position = origin + offset + screenDown * dy;
  }

  public void AlignBatteries(float span, float angle)
  {
    if (!HasBatteries) return;
    Vector3 origin = transform.position;
    Align(port.transform, portRest, origin, -span, angle);
    Align(starboard.transform, starboardRest, origin, span, angle);
  }

  bool CheckBattery(MeshRenderer surface, float x, float angle, bool alive)
  {
    if (surface.gameObject.activeSelf != alive || surface.gameObject.activeInHierarchy != alive) return false;
    if (alive && !surface.enabled) return false;
    Vector3 delta = surface.transform.position - transform.position;
    return Mathf.Abs(delta.x - x) < .01f && Mathf.Abs(-.5f * delta.y - .8660254f * delta.z - BatteryHeight(x,angle)) < .01f;
  }

  public bool VerifyBatteries(float span, float angle, bool leftAlive, bool rightAlive)
  {
    return HasBatteries && span > 0 &&
      CheckBattery(port, -span, angle, leftAlive) && CheckBattery(starboard, span, angle, rightAlive);
  }

  internal void Register(string part, Transform joint, MeshRenderer mesh)
  {
    if (part != "submergedHull") surfaces.Add(mesh);
    switch (part)
    {
      case "turret": turret=joint; break;
      case "body": hull = joint; break;
      case "propeller": props.Add(joint); break;
      case "rotorHub": rotor = joint; break;
      case "scanner": scanner = joint; break;
      case "rack": rack = joint; break;
      case "missile": missile = joint.gameObject; break;
      case "leftPod": left = joint.gameObject; break;
      case "rightPod": right = joint.gameObject; break;
      case "leftBattery":
        deckGuns = name=="ship" || name=="carrier" || name=="train" || name=="heavy-tank" || name=="heavy-fort";
        port = mesh; portRest = joint.localPosition; left = joint.gameObject; break;
      case "rightBattery": starboard = mesh; starboardRest = joint.localPosition; right = joint.gameObject; break;
      case "fan":
        if (joint.parent.name == "leftBattery") fanL = joint;
        else fanR = joint;
        break;
      case "leftStep": stepL = joint; break;
      case "rightStep": stepR = joint; break;
      case "shoulders": guard = joint.gameObject; break;
      case "breastplate": plate = joint.gameObject; break;
      case "submergedHull": trace = mesh; trace.enabled = false; break;
    }
  }
}
