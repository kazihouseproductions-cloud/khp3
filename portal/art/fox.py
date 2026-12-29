# Original production sample for the Alif project. Build and render with Blender 5.
import bpy as b, math, os, pathlib, random
from mathutils import Vector
b.ops.wm.read_factory_settings(use_empty=True)
out=pathlib.Path(__file__).resolve().parents[1]/'media'
out.mkdir(exist_ok=True)
s=b.context.scene
s.render.engine='CYCLES'
s.cycles.samples=12
s.cycles.use_denoising=True
s.cycles.max_bounces=4
try:
 pref=b.context.preferences.addons['cycles'].preferences
 pref.compute_device_type='OPTIX'
 pref.get_devices()
 for d in pref.devices: d.use=d.type=='OPTIX'
 if any(d.use for d in pref.devices): s.cycles.device='GPU'
except: pass
s.render.resolution_percentage=100
s.render.film_transparent=True
s.view_settings.view_transform='AgX'
s.view_settings.look='AgX - Medium High Contrast'
s.world=b.data.worlds.new('Skylight')
s.world.color=(.55,.62,.73)
def mat(name,hex,r=.6,grain=False):
 m=b.data.materials.new(name);m.use_nodes=True
 ns=m.node_tree.nodes;links=m.node_tree.links;p=ns.get('Principled BSDF')
 p.inputs['Base Color'].default_value=tuple((int(hex[i:i+2],16)/255)**2.2 for i in [0,2,4])+(1,)
 p.inputs['Roughness'].default_value=r
 if grain:
  n=ns.new('ShaderNodeTexNoise');n.inputs['Scale'].default_value=175
  bump=ns.new('ShaderNodeBump'); bump.inputs['Strength'].default_value=.27;bump.inputs['Distance'].default_value=.023
  links.new(n.outputs['Fac'],bump.inputs['Height']);links.new(bump.outputs['Normal'],p.inputs['Normal'])
  p.inputs['Sheen Weight'].default_value=.19
 return m
orange=mat('Burnt orange','e56a25',.77,True);cream=mat('Buttermilk','ffe6be',.75,True);tips=mat('Cocoa','4b231d',.7,True)
ear=mat('Rose','f79a70',.77,True);eye=mat('Glass','21171a',.19);nose=mat('Velvet nose','331e22',.37)
green=mat('Pine scarf','117571',.79,True);light=mat('Mint','79cfaf',.78,True);dots=mat('Spots','ac4921');white=mat('Catchlights','ffffff')
def mesh(name,v,f,m,sub=2):
 me=b.data.meshes.new(name);me.from_pydata(v,[],f);me.update();o=b.data.objects.new(name,me);s.collection.objects.link(o)
 me.materials.append(m)
 for p in me.polygons:p.use_smooth=True
 if sub:
  md=o.modifiers.new('Smooth','SUBSURF');md.levels=md.render_levels=sub
 return o
def egg(name,m,loc,sc,ang=0,power=1,tilt=0):
 def pw(x):return math.copysign(abs(x)**power,x)
 v=[];f=[];n=24
 for j in range(13):
  ph=math.pi*(j/12-.5);z=pw(math.sin(ph));r=pw(math.cos(ph))
  for i in range(n):
   a=i*2*math.pi/n;v.append((r*pw(math.cos(a))*(1-tilt*z),r*pw(math.sin(a)),z))
   if j:
    t=j*n+i;q=j*n+(i+1)%n
    f.append((t-n,q-n,q,t))
 o=mesh(name,v,f,m,1);o.location=loc;o.scale=sc;o.rotation_euler.y=ang;return o
def arc(m,pts,r):
 c=b.data.curves.new('Stitch','CURVE');c.dimensions='3D';c.resolution_u=12;c.bevel_depth=r;c.bevel_resolution=3
 cr=c.splines.new('BEZIER');cr.bezier_points.add(len(pts)-1)
 for pt,p in zip(cr.bezier_points,pts):pt.co=p;pt.handle_left_type=pt.handle_right_type='AUTO'
 c.materials.append(m);o=b.data.objects.new('Seam',c);s.collection.objects.link(o)
egg('Hood',green,(0,.1,-1.26),(.95,.68,.76),power=.83)
egg('Wrap',green,(0,0,-.9),(.91,.79,.26),-.09,.78)
egg('Collar',green,(0,0,-.73),(.94,.75,.26),.11,.8)
egg('Stripe',light,(0,0,-.81),(.925,.77,.085),.09,.84)
egg('Head',orange,(0,0,.15),(1.24,.91,.96),power=.85,tilt=.12)
for i in [-1,1]:
 egg('Ear',tips,(i*.89,0,1.03),(.43,.32,.73),i*.37,.86,.5)
 egg('Ear fur',orange,(i*.86,-.06,.97),(.44,.32,.69),i*.37,.89,.45)
 egg('Ear inside',ear,(i*.94,-.318,1.12),(.255,.093,.441),i*.37,.88,.47)
 egg('Cheek fur',cream,(i*.60,-.47,-.19),(.757,.44,.465),i*-.22,.92,.0)
 for j in range(2):egg('Tuft',cream,(i*(1.08-.07*j),-.434,-.13-j*.22),(.19,.207,.39),i*1.12,.97,.5)
 egg('Eye',eye,(i*.548,-.866,.218),(.134,.115,.182))
 egg('Glint',white,(i*.548-.037,-.97,.28),(.033,.014,.034))
 egg('Brow',tips,(i*.538,-.824,.542),(.157,.058,.048),i*.21)
 egg('Muzzle',cream,(i*.18,-.88,-.203),(.39,.35,.30),i*.24)
 for x,z in [(0,0),(.11,.045),(.084,-.066)]:
  egg('Freckle',dots,(i*(.74+x),-.914+x*.07,-.119+z),(.032,.017,.027))
 arc(nose,[(0,-1.23,-.182),(i*.099,-1.236,-.237),(i*.201,-1.231,-.19)],.014)
egg('Nose',nose,(0,-1.198,-.075),(.212,.147,.138),power=.84,tilt=-.22)
for j in range(3):egg('Fringe',orange,(-.25+j*.17,-.41,1.038-j*.036),(.11,.115,.23),-.79,.91,.45)
def aim(o,to=(0,0,0)):o.rotation_euler=(Vector(to)-o.location).to_track_quat('-Z','Y').to_euler()
for loc,energy,color,sz in [((-3,-4,5),590,(1,.87,.73),4),((3,1,4),850,(1,.78,.58),3),((3,-4,1),165,(.78,.91,1),3)]:
 b.ops.object.light_add(type='AREA',location=loc);o=b.context.object;o.data.energy=energy;o.data.color=color;o.data.shape='DISK';o.data.size=sz;aim(o)
b.ops.object.camera_add();cam=b.context.object;s.camera=cam;cam.data.type='ORTHO';cam.data.ortho_scale=4.9
def pose(a):
 cam.location=(math.sin(a)*9,-math.cos(a)*9,1.02);aim(cam,(0,0,.14))
def render(name):
 s.render.filepath=str(out/(name+'.png'));b.ops.render.render(write_still=True)
s.render.resolution_x=1000;s.render.resolution_y=660
pose(-.45);b.ops.wm.save_as_mainfile(filepath=str(out/'alif.blend'),compress=True)
render('hero')
pose(0);render('front');pose(1.35);render('side')
pose(.54)
clay=mat('Clay','ddd6c9')
s.view_layers[0].material_override=clay
render('clay')
s.view_layers[0].material_override=None
s.render.resolution_x=720;s.render.resolution_y=480;s.cycles.samples=5
for j in range(72):
 pose(.52+math.pi*2*j/72);render('frame%03d'%j)
